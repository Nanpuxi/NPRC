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
using AARC.WebApi.Models.DbModels.Files;
using AARC.WebApi.Services.App.HttpAuthInfo;

namespace AARC.WebApi.Repos.Files
{
    public class UserFavoriteRepo(
        AarcContext context,
        HttpUserIdProvider httpUserIdProvider
        ) : Repo<UserFavorite>(context)
    {
        public int Add(UserFavoriteType type, int objectId, string? group)
        {
            if (group is not null && group.Length > UserFavorite.groupMaxLength)
                group = group[..UserFavorite.groupMaxLength];
            var uid = httpUserIdProvider.RequireUserId();
            var existing = All.FirstOrDefault(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.ObjectId == objectId
                && x.Group == group);
            if (existing is not null)
            {
                if (existing.Deleted)
                {
                    existing.Deleted = false;
                    existing.Group = group;
                    // 复活视为一次新的收藏行为，保证"近期收藏"统计语义正确
                    existing.LastActive = DateTime.Now;
                    base.Update(existing, true);
                }
                return existing.Id;
            }
            var now = DateTime.Now;
            var model = new UserFavorite
            {
                OwnerUserId = uid,
                Type = type,
                ObjectId = objectId,
                Group = group,
                LastActive = now
            };
            Context.Add(model);
            if (group is not null)
                EnsureGroupMarker(type, group, uid, now);
            Context.SaveChanges();
            return model.Id;
        }

        public void Remove(int id)
        {
            var uid = httpUserIdProvider.RequireUserId();
            var model = base.Get(id) ?? throw new RqEx("找不到指定数据");
            if (model.OwnerUserId != uid)
                throw new RqEx("无权操作");
            base.FakeRemove(model);
        }

        public UserFavorite? GetByTypeAndObjectId(UserFavoriteType type, int objectId)
        {
            var uid = httpUserIdProvider.RequireUserId();
            return Existing.FirstOrDefault(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.ObjectId == objectId);
        }

        public Dictionary<int, int> GetFavoriteIdMap(UserFavoriteType type, List<int> objectIds)
        {
            var uid = httpUserIdProvider.UserIdLazy.Value;
            if (uid <= 0 || objectIds.Count == 0)
                return [];
            var existingMap = Existing
                .Where(x =>
                    x.OwnerUserId == uid
                    && x.Type == type
                    && objectIds.Contains(x.ObjectId))
                .GroupBy(x => x.ObjectId)
                .ToDictionary(x => x.Key, x => x.First().Id);
            return objectIds.ToDictionary(
                id => id,
                id => existingMap.TryGetValue(id, out var favoriteId) ? favoriteId : 0);
        }

        /// <summary>
        /// 统计各对象被"正式及以上账号"（<see cref="UserType.Member"/> 及以上）收藏的人数，
        /// 同一用户多行（不同分组）只计一次；
        /// 传入 <paramref name="since"/> 时仅统计该时间之后发生/复活的收藏（"近期收藏暴增"排序用）
        /// </summary>
        public Dictionary<int, int> GetMemberFavoriteCountMap(
            UserFavoriteType type, List<int> objectIds, DateTime? since = null)
        {
            if (objectIds.Count == 0)
                return [];
            var q =
                from fav in Existing
                join u in Context.Users.Existing() on fav.OwnerUserId equals u.Id
                where fav.Type == type
                    && objectIds.Contains(fav.ObjectId)
                    && u.Type >= UserType.Member
                select fav;
            if (since.HasValue)
                q = q.Where(fav => fav.LastActive >= since.Value);
            return q
                .GroupBy(fav => fav.ObjectId)
                .Select(g => new
                {
                    ObjectId = g.Key,
                    Count = g.Select(x => x.OwnerUserId).Distinct().Count()
                })
                .ToDictionary(x => x.ObjectId, x => x.Count);
        }

        public UserFavoriteIdPage GetSaveIds(UserFavoriteType type, string? group, int skip, int take)
        {
            var uid = httpUserIdProvider.RequireUserId();
            var q = Existing
                .Where(x =>
                    x.OwnerUserId == uid
                    && x.Type == type
                    && x.ObjectId > 0);
            if (!string.IsNullOrEmpty(group))
                q = q.Where(x => x.Group == group);
            var objectIds = q
                .GroupBy(x => x.ObjectId)
                .Select(g => g.Key);
            var ids = (
                from objectId in objectIds
                join save in Context.Saves.Existing() on objectId equals save.Id
                orderby save.LastActive descending
                select objectId)
                .Skip(skip)
                .Take(take + 1)
                .ToList();
            var hasMore = ids.Count > take;
            if (hasMore)
                ids.RemoveAt(ids.Count - 1);
            return new UserFavoriteIdPage { Ids = ids, HasMore = hasMore };
        }

        public List<int> GetUserFileFavoriteIds(UserFavoriteType type, string? search, int skip, int take, UserFileType? fileType = null)
        {
            var uid = httpUserIdProvider.RequireUserId();
            var q = Existing
                .Where(x =>
                    x.OwnerUserId == uid
                    && x.Type == type
                    && x.ObjectId > 0);
            if (fileType.HasValue)
            {
                var typedIds = Context.UserFiles.Existing()
                    .Where(x => x.Type == fileType.Value)
                    .Select(x => x.Id)
                    .ToList();
                q = q.Where(x => typedIds.Contains(x.ObjectId));
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var userFileQ = Context.UserFiles.Existing();
                userFileQ = Context is AarcSqliteContext
                    ? userFileQ.Where(x => x.DisplayName.ToLower().Contains(search.ToLower()))
                    : userFileQ.Where(x => x.DisplayName.Contains(search));
                var matchedIds = userFileQ.Select(x => x.Id).ToList();
                q = q.Where(x => matchedIds.Contains(x.ObjectId));
            }
            var ids = q
                .GroupBy(x => x.ObjectId)
                .Select(g => new { ObjectId = g.Key, LastActive = g.Max(x => x.LastActive) })
                .OrderByDescending(x => x.LastActive)
                .Skip(skip)
                .Take(take)
                .Select(x => x.ObjectId)
                .ToList();
            return ids;
        }

        public bool SetGroups(UserFavoriteType type, int objectId, List<string> groups)
        {
            var uid = httpUserIdProvider.RequireUserId();
            groups = groups
                .Select(g => g.Length > UserFavorite.groupMaxLength ? g[..UserFavorite.groupMaxLength] : g)
                .Distinct()
                .ToList();
            var targetGroups = groups.ToHashSet();
            var now = DateTime.Now;

            var allExistingWithGroup = All
                .Where(x => x.OwnerUserId == uid && x.Type == type && x.ObjectId == objectId && x.Group != null)
                .ToList();
            var activeFavorites = allExistingWithGroup.Where(x => !x.Deleted).ToList();
            var activeGroups = activeFavorites.Select(x => x.Group!).ToHashSet();

            foreach (var group in groups)
            {
                if (activeGroups.Contains(group))
                    continue;
                var deleted = allExistingWithGroup.FirstOrDefault(x => x.Deleted && x.Group == group);
                if (deleted is not null)
                {
                    deleted.Deleted = false;
                    deleted.LastActive = now;
                    Context.Update(deleted);
                }
                else
                {
                    Context.Add(new UserFavorite
                    {
                        OwnerUserId = uid,
                        Type = type,
                        ObjectId = objectId,
                        Group = group,
                        LastActive = now
                    });
                }
                EnsureGroupMarker(type, group, uid, now);
            }

            foreach (var fav in activeFavorites)
            {
                if (targetGroups.Contains(fav.Group!))
                    continue;
                fav.Deleted = true;
                fav.LastActive = now;
                Context.Update(fav);
            }

            Context.SaveChanges();
            return Existing.Any(x => x.OwnerUserId == uid && x.Type == type && x.ObjectId == objectId);
        }

        public List<GroupWithStatus> GetGroups(UserFavoriteType type, int objectId)
        {
            var uid = httpUserIdProvider.RequireUserId();
            var allGroups = Existing
                .Where(x => x.OwnerUserId == uid && x.Type == type && x.Group != null)
                .Select(x => x.Group!)
                .Distinct()
                .ToList();
            var objectGroups = Existing
                .Where(x => x.OwnerUserId == uid && x.Type == type && x.ObjectId == objectId && x.Group != null)
                .Select(x => x.Group!)
                .Distinct()
                .ToHashSet();
            return allGroups.Select(g => new GroupWithStatus
            {
                Name = g,
                Checked = objectGroups.Contains(g)
            }).ToList();
        }

        public void RenameGroup(UserFavoriteType type, string oldName, string newName)
        {
            if (oldName.Length > UserFavorite.groupMaxLength)
                oldName = oldName[..UserFavorite.groupMaxLength];
            if (newName.Length > UserFavorite.groupMaxLength)
                newName = newName[..UserFavorite.groupMaxLength];
            var uid = httpUserIdProvider.RequireUserId();
            var oldGroupFavorites = All.Where(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.Group == oldName).ToList();
            if (oldGroupFavorites.Count == 0)
                return;

            var targetHasMarker = All.Any(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.Group == newName
                && x.ObjectId == 0
                && !x.Deleted);

            var now = DateTime.Now;
            foreach (var fav in oldGroupFavorites)
            {
                if (fav.ObjectId == 0 && targetHasMarker)
                {
                    fav.Deleted = true;
                }
                else
                {
                    fav.Group = newName;
                }
                fav.LastActive = now;
                Context.Update(fav);
            }
            Context.SaveChanges();
        }

        public void DeleteGroup(UserFavoriteType type, string groupName)
        {
            if (groupName.Length > UserFavorite.groupMaxLength)
                groupName = groupName[..UserFavorite.groupMaxLength];
            var uid = httpUserIdProvider.RequireUserId();
            var favorites = All.Where(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.Group == groupName).ToList();
            var now = DateTime.Now;
            foreach (var fav in favorites)
            {
                fav.Deleted = true;
                fav.LastActive = now;
                Context.Update(fav);
            }
            Context.SaveChanges();
        }

        private void EnsureGroupMarker(UserFavoriteType type, string group, int uid, DateTime now)
        {
            var marker = All.FirstOrDefault(x =>
                x.OwnerUserId == uid
                && x.Type == type
                && x.ObjectId == 0
                && x.Group == group);
            if (marker is null)
            {
                Context.Add(new UserFavorite
                {
                    OwnerUserId = uid,
                    Type = type,
                    ObjectId = 0,
                    Group = group,
                    LastActive = now
                });
            }
            else if (marker.Deleted)
            {
                marker.Deleted = false;
                marker.LastActive = now;
                Context.Update(marker);
            }
        }
    }

    public class GroupWithStatus
    {
        public string Name { get; set; } = string.Empty;
        public bool Checked { get; set; }
    }

    public class UserFavoriteIdPage
    {
        public List<int> Ids { get; set; } = [];
        public bool HasMore { get; set; }
    }
}
