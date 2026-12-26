// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Repos.Saves;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.Saves;
using AARC.WebApi.Utils;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.Saves
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    [RateLimit(20, 40)]
    public class SaveFolderController(
        SaveFolderRepo saveFolderRepo,
        SaveFolderRelationRepo saveFolderRelationRepo,
        SaveDtoEnrichService saveDtoEnrichService
        ) : Controller
    {
        [HttpGet]
        public List<SaveFolderDto> GetMyFolders(int parentFolderId = 0, string orderBy = "custom")
        {
            return saveFolderRepo.GetMyFolders(parentFolderId == 0 ? null : parentFolderId, orderBy);
        }

        [HttpGet]
        public List<SaveFolderDto> GetAllMyFolders()
        {
            return saveFolderRepo.GetAllMyFolders();
        }

        [HttpPost]
        [UserCheck]
        public bool Create([FromBody] SaveFolderDto dto)
        {
            saveFolderRepo.Create(dto);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool Update([FromBody] SaveFolderDto dto)
        {
            saveFolderRepo.Update(dto);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool Move(int id, int targetParentFolderId)
        {
            saveFolderRepo.Move(id, targetParentFolderId);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool Rearrange([FromBody] List<int> order)
        {
            saveFolderRepo.Rearrange(order);
            return true;
        }

        [HttpDelete]
        [UserCheck]
        public bool Remove(int id)
        {
            saveFolderRepo.Remove(id);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool AddSaveToFolder(int saveId, int folderId)
        {
            saveFolderRelationRepo.AddToFolder(saveId, folderId);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool RemoveSaveFromFolder(int saveId, int folderId)
        {
            saveFolderRelationRepo.RemoveFromFolder(saveId, folderId);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool MoveSaveToFolder(int saveId, int fromFolderId, int toFolderId)
        {
            saveFolderRelationRepo.MoveToFolder(saveId, fromFolderId, toFolderId);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool RearrangeSavesInFolder(int folderId, [FromBody] List<int> saveOrder)
        {
            saveFolderRelationRepo.RearrangeInFolder(folderId, saveOrder);
            return true;
        }

        [HttpGet]
        public List<int> GetSaveIdsInFolder(int folderId)
        {
            return saveFolderRelationRepo.GetSaveIdsInFolder(folderId);
        }

        [HttpGet]
        public List<int> GetFolderIdsOfSave(int saveId)
        {
            return saveFolderRelationRepo.GetFolderIdsOfSave(saveId);
        }

        [HttpGet]
        public List<SaveFolderPathItem> GetPath(int folderId)
        {
            return saveFolderRepo.GetPath(folderId);
        }

        [HttpGet]
        public SaveFolderDto? GetFolderInfo(int folderId)
        {
            return saveFolderRepo.GetFolderInfo(folderId);
        }

        [HttpGet]
        public List<SaveDto> GetSavesInFolder(int folderId, string orderBy = "custom")
        {
            var list = saveFolderRelationRepo.GetSavesInFolder(folderId, orderBy);
            saveDtoEnrichService.EnrichSaveMini(list);
            saveDtoEnrichService.EnrichUserName(list, isForMySaves: true);
            saveDtoEnrichService.EnrichPrivilege(list, true);
            saveDtoEnrichService.EnrichComment(list);
            saveDtoEnrichService.EnrichFavStatus(list);
            return list;
        }
    }
}
