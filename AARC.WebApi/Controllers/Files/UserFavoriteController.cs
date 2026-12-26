// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Repos.Files;
using AARC.WebApi.Repos.Saves;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.Saves;
using AARC.WebApi.Utils;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.Files
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    [RateLimit(20, 60)]
    public class UserFavoriteController(
        UserFavoriteRepo userFavoriteRepo,
        UserFileRepo userFileRepo,
        SaveRepo saveRepo,
        SaveDtoEnrichService saveDtoEnrichService
        ) : Controller
    {
        [HttpPost]
        [UserCheck]
        public bool Add(
            [FromForm] UserFavoriteType type,
            [FromForm] int objectId,
            [FromForm] string? group = null)
        {
            userFavoriteRepo.Add(type, objectId, group);
            return true;
        }

        [HttpDelete]
        [UserCheck]
        public bool Remove([FromForm] int id)
        {
            userFavoriteRepo.Remove(id);
            return true;
        }

        [HttpGet]
        public UserFavoriteStatusDto IsFavorited(UserFavoriteType type, int objectId)
        {
            var model = userFavoriteRepo.GetByTypeAndObjectId(type, objectId);
            return new UserFavoriteStatusDto
            {
                Id = model?.Id ?? 0,
                IsFavorited = model is not null
            };
        }

        [HttpGet]
        public List<GroupWithStatus> Groups(UserFavoriteType type, int objectId)
        {
            return userFavoriteRepo.GetGroups(type, objectId);
        }

        [HttpGet]
        [UserCheck]
        public UserFavoriteSavesDto GetSaves(
            UserFavoriteType type,
            string? group = null,
            int skip = 0,
            int take = 30)
        {
            if (take > 30)
                take = 30;
            var page = userFavoriteRepo.GetSaveIds(type, group, skip, take);
            var list = saveRepo.GetByIds(page.Ids);
            saveDtoEnrichService.EnrichSaveMini(list);
            saveDtoEnrichService.EnrichUserName(list);
            saveDtoEnrichService.EnrichPrivilege(list, true);
            saveDtoEnrichService.EnrichComment(list);
            saveDtoEnrichService.EnrichFavStatus(list);
            return new UserFavoriteSavesDto
            {
                Saves = list,
                HasMore = page.HasMore
            };
        }

        [HttpPost]
        [UserCheck]
        public bool SetGroups(
            [FromForm] UserFavoriteType type,
            [FromForm] int objectId,
            [FromForm] List<string> groups)
        {
            return userFavoriteRepo.SetGroups(type, objectId, groups);
        }

        [HttpPost]
        [UserCheck]
        public bool RenameGroup(
            [FromForm] UserFavoriteType type,
            [FromForm] string oldName,
            [FromForm] string newName)
        {
            userFavoriteRepo.RenameGroup(type, oldName, newName);
            return true;
        }

        [HttpDelete]
        [UserCheck]
        public bool DeleteGroup(
            [FromForm] UserFavoriteType type,
            [FromForm] string groupName)
        {
            userFavoriteRepo.DeleteGroup(type, groupName);
            return true;
        }

        [HttpGet]
        [UserCheck]
        public List<UserFileDto> GetUserFiles(
            UserFavoriteType type,
            string? search = null,
            int skip = 0,
            int take = 30,
            UserFileType? fileType = null)
        {
            if (take > 30)
                take = 30;
            var ids = userFavoriteRepo.GetUserFileFavoriteIds(type, search, skip, take, fileType);
            return userFileRepo.GetUserFileDtosByIds(ids);
        }
    }

    public class UserFavoriteStatusDto
    {
        public int Id { get; set; }
        public bool IsFavorited { get; set; }
    }

    public class UserFavoriteSavesDto
    {
        public List<SaveDto> Saves { get; set; } = [];
        public bool HasMore { get; set; }
    }
}
