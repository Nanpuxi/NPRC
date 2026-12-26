// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.Db.Context;
using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Models.DbModels.Enums.AuthGrantTypes;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Repos;
using AARC.WebApi.Repos.Files;
using AARC.WebApi.Services.Identities.AuthGrants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Controllers.Files
{
    [AllowAnonymous]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class UserFileRecommendController(
        AarcContext context,
        UserFileRepo userFileRepo,
        AuthGrantCheckService authGrantCheckService
        ) : Controller
    {
        /// <summary>
        /// 随机获取一些当前用户可查看的公开资源
        /// </summary>
        [HttpGet]
        public List<UserFileDto> Get(int count = 5, UserFileType? type = null)
        {
            if (count < 1) count = 1;
            if (count > 20) count = 20;

            const int latestPoolSize = 300;

            // 粗略筛选：找出含有"允许所有人查看"授权的资源
            //（包括针对本体的授权和针对所有者的全局授权）
            var grantedFileIds = context.AuthGrants.AsNoTracking().Existing()
                .Where(x => x.On == AuthGrantOn.UserFile
                            && x.Type == (byte)AuthGrantTypeOfUserFile.View
                            && x.To == AuthGrantTo.All
                            && x.Flag == true
                            && x.OnId > 0)
                .Select(x => x.OnId)
                .ToList();

            var grantedOwnerIds = context.AuthGrants.AsNoTracking().Existing()
                .Where(x => x.On == AuthGrantOn.UserFile
                            && x.Type == (byte)AuthGrantTypeOfUserFile.View
                            && x.To == AuthGrantTo.All
                            && x.Flag == true
                            && x.UserId > 0)
                .Select(x => x.UserId)
                .ToList();

            var latestFiles = (
                from f in context.UserFiles.AsNoTracking().Existing()
                join u in context.Users.AsNoTracking().Existing() on f.OwnerUserId equals u.Id
                where (grantedFileIds.Contains(f.Id) || grantedOwnerIds.Contains(f.OwnerUserId))
                    && (!type.HasValue || f.Type == type.Value)
                orderby f.LastActive descending
                select new { f.Id, f.OwnerUserId }
            ).Take(latestPoolSize).ToList();

            if (latestFiles.Count == 0)
                return [];

            var latestIds = latestFiles.Select(x => x.Id).ToList();
            var accessible = authGrantCheckService
                .CalculateFor(AuthGrantOn.UserFile, latestIds, (byte)AuthGrantTypeOfUserFile.View, defaultAllow: false);

            var allowedIds = latestFiles
                .Where((x, i) => accessible.ElementAtOrDefault(i))
                .Select(x => x.Id)
                .ToList();

            if (allowedIds.Count == 0)
                return [];

            Shuffle(allowedIds);
            var selectedIds = allowedIds.Take(count).ToList();
            return userFileRepo.GetUserFileDtosByIds(selectedIds);
        }

        private static void Shuffle(List<int> list)
        {
            for (int i = list.Count - 1; i > 0; i--)
            {
                int j = Random.Shared.Next(i + 1);
                (list[i], list[j]) = (list[j], list[i]);
            }
        }
    }
}
