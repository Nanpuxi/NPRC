// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.Db.Context;
using AARC.WebApi.Models.Db.Context.Specific;
using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Models.DbModels.Enums.AuthGrantTypes;
using AARC.WebApi.Models.DbModels.Files;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Models.DbModels.Saves;
using AARC.WebApi.Services.App.HttpAuthInfo;
using AARC.WebApi.Services.App.Mapping;
using AARC.WebApi.Services.Files;
using AARC.WebApi.Services.Identities.AuthGrants;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;

namespace AARC.WebApi.Repos.Files
{
    public class UserFileRepo(
        AarcContext context,
        UserFileService userFileService,
        HttpUserIdProvider httpUserIdProvider,
        HttpUserInfoService httpUserInfoService,
        UserFavoriteRepo userFavoriteRepo,
        IMapper mapper,
        AuthGrantCheckService authGrantCheckService
        ) : Repo<UserFile>(context)
    {
        private const int fileSizeLimitMB = 3;
        private const int fileSizeLimitKBOfSvg = 1024;
        private const int totalSizeLimitMB = 200;
        /// <summary>
        /// "近期收藏暴增"排序的统计时间窗（天）
        /// </summary>
        private const int recentFavoriteDays = 7;
        private readonly static string[] extAllowed 
            = [".png", ".jpg", ".jpeg", ".svg", ".webp", ".json"];
        public void Add(
            IFormFile? f,
            IFormFile? thumb,
            string? displayName,
            string? intro,
            UserFileType type = UserFileType.Icon)
        {
            if (f is null)
                throw new RqEx("上传失败");
            CheckModel(displayName, intro);
            var uid = httpUserIdProvider.RequireUserId();
            CheckFile(f);
            CheckTotalSizeLimit(uid);
            userFileService.Write(
                f.OpenReadStream(), f.FileName,
                thumb?.OpenReadStream(),
                out var storeName, out int size);
            UserFile userFile = new()
            {
                DisplayName = displayName ?? Path.GetRandomFileName(),
                StoreName = storeName,
                UniqueName = GenerateUniqueName(),
                Intro = intro,
                OwnerUserId = uid,
                Size = size,
                Type = type
            };
            Add(userFile);
        }

        /// <summary>
        /// 生成 16 位 0-9A-Z 随机串，作为资源的稳定公开标识
        /// </summary>
        private static string GenerateUniqueName()
        {
            const string chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
            return new string(Enumerable.Range(0, 16)
                .Select(_ => chars[RandomNumberGenerator.GetInt32(chars.Length)])
                .ToArray());
        }

        public void Edit(int id, string? displayName, string? intro)
        {
            CheckModel(displayName, intro);
            var uid = httpUserIdProvider.RequireUserId();
            var model = base.Get(id) ?? throw new RqEx("找不到指定数据");
            if (model.OwnerUserId != uid) throw new RqEx("无权操作");
            model.DisplayName = displayName ?? Path.GetRandomFileName();
            model.Intro = intro;
            base.Update(model, true);
        }

        /// <summary>
        /// 覆盖已有资源的文件内容：不新建/删除实体，仅写新文件并更新 StoreName 等字段。
        /// </summary>
        public void Overwrite(int id, IFormFile? f, IFormFile? thumb, string? intro)
        {
            if (f is null)
                throw new RqEx("上传失败");
            var uid = httpUserIdProvider.RequireUserId();
            var model = base.Get(id) ?? throw new RqEx("找不到指定数据");
            if (model.OwnerUserId != uid) throw new RqEx("无权操作");
            if (intro is not null && intro.Length >= UserFile.introMaxLength)
                throw new RqEx("简介过长");
            CheckFile(f);
            CheckTotalSizeLimit(uid, excludingId: model.Id);
            var oldStoreName = model.StoreName;
            userFileService.Write(
                f.OpenReadStream(), f.FileName,
                thumb?.OpenReadStream(),
                out var storeName, out int size);
            if (oldStoreName != storeName
                && !Existing.Any(x => x.StoreName == oldStoreName && x.Id != model.Id))
                userFileService.DeletePhysical(oldStoreName);
            model.StoreName = storeName;
            model.Size = size;
            if (intro is not null)
                model.Intro = intro;
            base.Update(model, true);
        }

        /// <summary>
        /// 按 uniqueName 获取文件的存储信息（匿名内容输出用：与 /userfile 静态路径等价，仅多一步 uniqueName → StoreName 解析）
        /// </summary>
        public (string StoreName, DateTime LastActive)? GetContentInfo(string uniqueName)
        {
            var model = Existing.AsNoTracking()
                .Where(x => x.UniqueName == uniqueName)
                .Select(x => new { x.StoreName, x.LastActive })
                .FirstOrDefault();
            if (model is null)
                return null;
            return (model.StoreName, model.LastActive);
        }

        /// <summary>
        /// 查找当前用户名下同类型、同名的资源（preflight，用于覆盖确认）
        /// </summary>
        public UserFileDto? FindExisting(string displayName, UserFileType type)
        {
            var uid = httpUserIdProvider.RequireUserId();
            // DisplayName 大小写不敏感；sqlite 默认敏感，拉到内存再比较
            var model = Existing
                .Where(x => x.OwnerUserId == uid && x.Type == type)
                .AsEnumerable()
                .FirstOrDefault(x =>
                    string.Equals(x.DisplayName, displayName, StringComparison.OrdinalIgnoreCase));
            if (model is null)
                return null;
            var dto = mapper.Map<UserFile, UserFileDto>(model);
            dto.UrlThumb = userFileService.GetUrl(dto.StoreName, thumb: true);
            dto.UrlOriginal = userFileService.GetUrl(dto.StoreName, thumb: false);
            return dto;
        }

        /// <summary>
        /// 校验该用户已占用的文件总尺寸是否超过上限（<see cref="totalSizeLimitMB"/>MB）。
        /// 覆盖上传时被覆盖的旧文件不计入。
        /// </summary>
        private void CheckTotalSizeLimit(int uid, int excludingId = 0)
        {
            var q = Existing.Where(x => x.OwnerUserId == uid);
            if (excludingId > 0)
                q = q.Where(x => x.Id != excludingId);
            var total = q.Sum(x => (long?)x.Size) ?? 0L;
            if (total > totalSizeLimitMB * 1024L * 1024L)
                throw new RqEx($"你已达到文件总尺寸上限（{totalSizeLimitMB}MB）");
        }

        private static void CheckFile(IFormFile f)
        {
            var extLower = Path.GetExtension(f.FileName)?.ToLower();
            if (string.IsNullOrWhiteSpace(extLower))
                throw new RqEx("文件必须有后缀名");
            if (!extAllowed.Contains(extLower))
                throw new RqEx("不支持这种后缀名");
            if (f.Length > fileSizeLimitMB * 1024 * 1024)
                throw new RqEx($"文件不能大于 {fileSizeLimitMB}MB\n请调低质量或尺寸");
            if (extLower == ".svg")
            {
                if (f.Length > fileSizeLimitKBOfSvg * 1024)
                    throw new RqEx($"svg文件不能大于 {fileSizeLimitKBOfSvg}KB\n请勾选转换位图");
            }
        }

        public void Delete(int id)
        {
            var uid = httpUserIdProvider.RequireUserId();
            var model = base.Get(id) ?? throw new RqEx("找不到指定数据");
            if (model.OwnerUserId != uid) throw new RqEx("无权操作");
            base.FakeRemove(model);
            // TODO: 清理失去引用的文件
        }

        public List<UserFileDto> GetUserFiles(
            int skip, int take, string? nameSearch, string? orderby = null, UserFileType? type = null)
        {
            var q = Existing;

            //暂时只能看自己的
            var uid = httpUserIdProvider.RequireUserId();
            q = q.Where(x => x.OwnerUserId == uid);

            if (type.HasValue)
                q = q.Where(x => x.Type == type.Value);
            
            if (!string.IsNullOrWhiteSpace(nameSearch))
            {
                //sqlite默认大小写敏感，此处强制转为不敏感的（应该不怎么影响性能）
                q = Context is AarcSqliteContext
                    ? q.Where(x => x.DisplayName.ToLower().Contains(nameSearch.ToLower()))
                    : q.Where(x => x.DisplayName.Contains(nameSearch));
            }
            q = orderby?.ToLower() switch
            {
                "time" => q.OrderByDescending(x => x.LastActive),
                "name" => q.OrderBy(x => x.DisplayName),
                _ => q
            };
            if (skip > 0)
                q = q.Skip(skip);
            take = Math.Clamp(take, 1, 50);
            q = q.Take(take);
            var temp = (
                from f in q 
                join u in Context.Users
                on f.OwnerUserId equals u.Id
                select new
                {
                    UserFile = f,
                    OwnerName = u.Name
                }).ToList();
            List<UserFileDto> res = [];
            foreach (var t in temp)
            {
                var dto = mapper.Map<UserFile, UserFileDto>(t.UserFile);
                dto.OwnerUserName = t.OwnerName;
                dto.UrlThumb = userFileService.GetUrl(dto.StoreName, thumb: true);
                dto.UrlOriginal = userFileService.GetUrl(dto.StoreName, thumb: false);
                res.Add(dto);
            }
            var ids = res.Select(x => x.Id).ToList();
            var favMap = userFavoriteRepo.GetFavoriteIdMap(UserFavoriteType.UserFile, ids);
            var favCountMap = userFavoriteRepo.GetMemberFavoriteCountMap(UserFavoriteType.UserFile, ids);
            foreach (var dto in res)
            {
                if (favMap.TryGetValue(dto.Id, out var favId) && favId > 0)
                {
                    dto.IsFavorited = true;
                    dto.FavoriteId = favId;
                }
                dto.FavoriteCount = favCountMap.TryGetValue(dto.Id, out var count) ? count : 0;
            }
            FillIsPrivate(res);
            return res;
        }

        public List<string> GetPrefixes()
        {
            var uid = httpUserIdProvider.RequireUserId();
            var names = Existing
                .Where(x => x.OwnerUserId == uid)
                .Select(x => x.DisplayName)
                .Where(x => !string.IsNullOrWhiteSpace(x) && x.Contains('-'))
                .ToList();
            return names
                .Select(x => x!.Split('-'))
                .Where(x => x.Length >= 2)
                .Select(x => x[0])
                .Where(x => !string.IsNullOrWhiteSpace(x))
                .Select(x => x!)
                .Distinct()
                .OrderBy(x => x)
                .ToList();
        }

        /// <summary>
        /// 浏览/搜索"当前请求者可见"的资源：先在 SQL 侧粗筛（自己所有，或本体/所有者级存在
        /// 指向 All/AllMembers/当前用户的 View 允许授权），再按窗口流式做精确鉴权，
        /// skip/take 作用于精筛后的可见流，可任意深度分页（无候选池截断）。<br/>
        /// 广场浏览（search 为空）与搜索共用本方法，保证两者范围一致。<br/>
        /// search 支持 "u:用户名" 前缀限定所有者（可空格后再接名称关键词）；
        /// 管理员跳过可见性粗筛（可见全部，含零授权私有资源），
        /// 此类"对他人而言不公开"的资源会在 DTO 上标记 <see cref="UserFileDto.FavHidden"/>。
        /// </summary>
        public List<UserFileDto> GetAccessiblePaged(
            string? search, string? orderby, UserFileType? type, int skip, int take,
            bool excludeOwn = false, bool includeRecentFavCount = false)
        {
            take = Math.Clamp(take, 1, 50);
            var uid = httpUserIdProvider.UserIdLazy.Value;
            var isAdmin = uid > 0 && httpUserInfoService.IsAdmin;

            // 粗筛所需的授权信息（CalculateFor 是最终裁决者，此处只需取超集）
            var grants = Context.AuthGrants.AsNoTracking().Existing()
                .Where(x => x.On == AuthGrantOn.UserFile
                    && x.Type == (byte)AuthGrantTypeOfUserFile.View
                    && x.Flag)
                .Where(x => x.To == AuthGrantTo.All
                    || x.To == AuthGrantTo.AllMembers
                    || (x.To == AuthGrantTo.User && x.ToId == uid))
                .Select(x => new { x.UserId, x.OnId, x.To })
                .ToList();
            var grantedFileIds = grants.Where(x => x.OnId > 0).Select(x => x.OnId).ToList();
            var grantedOwnerIds = grants.Where(x => x.UserId > 0).Select(x => x.UserId).ToList();
            // "公开"（面向 All/AllMembers 允许）的授权子集，用于判定是否对请求者隐藏收藏信息
            var openGrantedFileIds = grants
                .Where(x => x.OnId > 0 && x.To is AuthGrantTo.All or AuthGrantTo.AllMembers)
                .Select(x => x.OnId).ToList();
            var openGrantedOwnerIds = grants
                .Where(x => x.UserId > 0 && x.To is AuthGrantTo.All or AuthGrantTo.AllMembers)
                .Select(x => x.UserId).ToList();

            var q = Existing.AsNoTracking();
            if (!isAdmin)
                q = q.Where(x => x.OwnerUserId == uid
                    || grantedFileIds.Contains(x.Id)
                    || grantedOwnerIds.Contains(x.OwnerUserId));
            if (excludeOwn)
                q = q.Where(x => x.OwnerUserId != uid);
            if (type.HasValue)
                q = q.Where(x => x.Type == type.Value);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                // "u:用户名"前缀：限定所有者（精确匹配），空格后可再接名称关键词
                if (keyword.StartsWith("u:", StringComparison.OrdinalIgnoreCase))
                {
                    var rest = keyword[2..];
                    var spaceIdx = rest.IndexOf(' ');
                    var ownerName = (spaceIdx >= 0 ? rest[..spaceIdx] : rest).Trim();
                    keyword = spaceIdx >= 0 ? rest[(spaceIdx + 1)..].Trim() : "";
                    if (ownerName.Length > 0)
                    {
                        var ownerIds = Context.Users.Existing()
                            .Where(u => u.Name == ownerName)
                            .Select(u => u.Id).ToList();
                        q = q.Where(x => ownerIds.Contains(x.OwnerUserId));
                    }
                }
                if (keyword.Length > 0)
                {
                    q = Context is AarcSqliteContext
                        ? q.Where(x => x.DisplayName.ToLower().Contains(keyword.ToLower()))
                        : q.Where(x => x.DisplayName.Contains(keyword));
                }
            }
            var ob = orderby?.ToLower();
            const int windowSize = 100;

            if (ob is "fav" or "favrecent")
            {
                // 计数类排序：候选 id 全量物化 + 一次预聚合 + 内存排序
                //（避免在 IQueryable 上排序退化为逐行相关子查询）
                var candidateIds = q.Select(x => x.Id).ToList();
                var since = ob == "favrecent"
                    ? DateTime.Now.AddDays(-recentFavoriteDays)
                    : (DateTime?)null;
                var countMap = userFavoriteRepo.GetMemberFavoriteCountMap(
                    UserFavoriteType.UserFile, candidateIds, since);
                var sortedIds = candidateIds
                    .OrderByDescending(id => countMap.TryGetValue(id, out var c) ? c : 0)
                    .ThenByDescending(id => id)
                    .ToList();
                var pageDtos = Finish(
                    FilterAccessibleWindowed(sortedIds.Chunk(windowSize), skip, take));
                if (since.HasValue)
                {
                    // "收藏暴增"模式：把近期新增收藏人数带给前端展示
                    foreach (var dto in pageDtos)
                        dto.RecentFavoriteCount = countMap.TryGetValue(dto.Id, out var c) ? c : 0;
                }
                else if (includeRecentFavCount)
                {
                    FillRecentCounts(pageDtos);
                }
                return pageDtos;
            }

            var ordered = ob switch
            {
                "name" => q.OrderBy(x => x.DisplayName).ThenBy(x => x.Id),
                _ => q.OrderByDescending(x => x.LastActive).ThenByDescending(x => x.Id)
            };
            var plainDtos = Finish(
                FilterAccessibleWindowed(DbIdWindows(), skip, take));
            if (includeRecentFavCount)
                FillRecentCounts(plainDtos);
            return plainDtos;

            // DB 侧按序流式取候选 id 窗口
            IEnumerable<IList<int>> DbIdWindows()
            {
                var offset = 0;
                while (true)
                {
                    var window = ordered.Select(x => x.Id).Skip(offset).Take(windowSize).ToList();
                    if (window.Count == 0)
                        yield break;
                    yield return window;
                    offset += window.Count;
                }
            }

            // 装配 DTO，并标记"对他人而言不公开"的资源（前端据此隐藏收藏入口）
            List<UserFileDto> Finish(List<int> ids)
            {
                var dtos = GetUserFileDtosByIds(ids);
                foreach (var dto in dtos)
                {
                    if (dto.OwnerUserId != uid
                        && !openGrantedFileIds.Contains(dto.Id)
                        && !openGrantedOwnerIds.Contains(dto.OwnerUserId))
                        dto.FavHidden = true;
                }
                return dtos;
            }

            // 仅对返回页补一次小聚合，填充近期新增收藏人数
            void FillRecentCounts(List<UserFileDto> dtos)
            {
                var recentSince = DateTime.Now.AddDays(-recentFavoriteDays);
                var recentMap = userFavoriteRepo.GetMemberFavoriteCountMap(
                    UserFavoriteType.UserFile, dtos.Select(x => x.Id).ToList(), recentSince);
                foreach (var dto in dtos)
                    dto.RecentFavoriteCount = recentMap.TryGetValue(dto.Id, out var c) ? c : 0;
            }
        }

        /// <summary>
        /// 对按目标顺序排列的候选 id 窗口流，逐窗口精确鉴权，
        /// 在"可见流"上应用 skip/take，攒满一页返回（无候选池截断）
        /// </summary>
        private List<int> FilterAccessibleWindowed(
            IEnumerable<IList<int>> windows, int skip, int take)
        {
            List<int> ids = new(take);
            var remainingSkip = skip;
            foreach (var window in windows)
            {
                if (window.Count == 0)
                    continue;
                var w = window as List<int> ?? window.ToList();
                var accessible = authGrantCheckService.CalculateFor(
                    AuthGrantOn.UserFile, w,
                    (byte)AuthGrantTypeOfUserFile.View, defaultAllow: false);
                for (var i = 0; i < w.Count && ids.Count < take; i++)
                {
                    if (!accessible[i])
                        continue;
                    if (remainingSkip > 0)
                    {
                        remainingSkip--;
                        continue;
                    }
                    ids.Add(w[i]);
                }
                if (ids.Count >= take)
                    break;
            }
            return ids;
        }

        public List<UserFileDto> GetUserFileDtosByIds(List<int> ids)
        {
            if (ids.Count == 0)
                return [];
            var temp = (
                from f in Existing.Where(x => ids.Contains(x.Id))
                join u in Context.Users on f.OwnerUserId equals u.Id
                select new { UserFile = f, OwnerName = u.Name }
            ).ToList();
            var dtoMap = temp.ToDictionary(
                t => t.UserFile.Id,
                t =>
                {
                    var dto = mapper.Map<UserFile, UserFileDto>(t.UserFile);
                    dto.OwnerUserName = t.OwnerName;
                    dto.UrlThumb = userFileService.GetUrl(dto.StoreName, thumb: true);
                    dto.UrlOriginal = userFileService.GetUrl(dto.StoreName, thumb: false);
                    return dto;
                });
            var res = ids.Select(id => dtoMap.TryGetValue(id, out var dto) ? dto : null)
                .Where(x => x is not null)
                .Cast<UserFileDto>()
                .ToList();
            var favMap = userFavoriteRepo.GetFavoriteIdMap(UserFavoriteType.UserFile, res.Select(x => x.Id).ToList());
            var favCountMap = userFavoriteRepo.GetMemberFavoriteCountMap(UserFavoriteType.UserFile, res.Select(x => x.Id).ToList());
            foreach (var dto in res)
            {
                if (favMap.TryGetValue(dto.Id, out var favId) && favId > 0)
                {
                    dto.IsFavorited = true;
                    dto.FavoriteId = favId;
                }
                dto.FavoriteCount = favCountMap.TryGetValue(dto.Id, out var count) ? count : 0;
            }
            FillIsPrivate(res);
            return res;
        }

        /// <summary>
        /// 标记"未对所有人公开"的资源：owner 全局级（OnId==0）与本文件上
        /// 均无面向 All/AllMembers 的 View 允许授权时视为私有
        /// </summary>
        private void FillIsPrivate(List<UserFileDto> dtos)
        {
            if (dtos.Count == 0)
                return;
            var fileIds = dtos.Select(x => x.Id).ToList();
            var ownerIds = dtos.Select(x => x.OwnerUserId).Distinct().ToList();
            var openGrants = Context.AuthGrants.AsNoTracking().Existing()
                .Where(x => x.On == AuthGrantOn.UserFile
                    && x.Type == (byte)AuthGrantTypeOfUserFile.View
                    && x.Flag
                    && (x.To == AuthGrantTo.All || x.To == AuthGrantTo.AllMembers))
                .Where(x => (x.OnId != 0 && fileIds.Contains(x.OnId))
                    || (x.OnId == 0 && ownerIds.Contains(x.UserId)))
                .Select(x => new { x.OnId, x.UserId })
                .ToList();
            var openFileIds = openGrants.Where(x => x.OnId != 0).Select(x => x.OnId).ToHashSet();
            var openOwnerIds = openGrants.Where(x => x.OnId == 0).Select(x => x.UserId).ToHashSet();
            foreach (var dto in dtos)
            {
                dto.IsPrivate = !openFileIds.Contains(dto.Id)
                    && !openOwnerIds.Contains(dto.OwnerUserId);
            }
        }

        private static void CheckModel(string? displayName, string? intro)
        {
            if (displayName is null)
                throw new RqEx("名称不能为空");
            if (displayName.Length >= UserFile.displayNameMaxLength)
                throw new RqEx("名称过长");
            if (intro is not null && intro.Length >= UserFile.introMaxLength)
                throw new RqEx("简介过长");
        }
    }

    public class UserFileDto
    {
        public int Id { get; set; }
        public string? DisplayName { get; set; }
        public string? StoreName { get; set; }
        public string? UniqueName { get; set; }
        public string? UrlThumb { get; set; }
        public string? UrlOriginal { get; set; }
        public int OwnerUserId { get; set; }
        public string? OwnerUserName { get; set; }
        public UserFileType Type { get; set; }
        public string? Intro { get; set; }
        public int Size { get; set; }
        public string? LastActive { get; set; }
        public bool IsFavorited { get; set; }
        public int FavoriteId { get; set; }
        public int FavoriteCount { get; set; }
        /// <summary>
        /// 近期（近 <c>recentFavoriteDays</c> 天）新增收藏人数，仅在"收藏暴增"排序模式下有值
        /// </summary>
        public int? RecentFavoriteCount { get; set; }
        /// <summary>
        /// 该资源对当前请求者而言"不公开"（例如管理员看到的零授权私有资源），
        /// 前端应隐藏收藏星标与收藏人数
        /// </summary>
        public bool FavHidden { get; set; }
        /// <summary>
        /// 该资源未对所有人公开（owner 全局级或本文件上均无面向 All/AllMembers 的
        /// View 允许授权，与请求者无关），不会出现在其他用户的资源广场浏览中；
        /// 前端可据此显示"私有"标识并隐藏近期新增收藏信息
        /// </summary>
        public bool IsPrivate { get; set; }
    }

    public class UserFileProfile : Profile
    {
        public UserFileProfile()
        {
            CreateMap<UserFileDto, UserFile>()
                .IgnoreLastActive();
            CreateMap<UserFile, UserFileDto>()
                .ForMember(
                    destinationMember: x => x.LastActive,
                    memberOptions: mem => mem.MapFrom(source => source.LastActive.ToString("yyyy-MM-dd HH:mm")));
        }
    }
}
