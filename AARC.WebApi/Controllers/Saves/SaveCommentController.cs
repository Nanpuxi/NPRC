// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Repos.Saves;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.App.HttpAuthInfo;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.Saves
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class SaveCommentController(
        SaveCommentRepo saveCommentRepo,
        HttpUserInfoService httpUserInfoService,
        SaveRepo saveRepo
        ) : Controller
    {
        [HttpPost]
        [UserCheck]
        public bool Add(
            [FromForm] int saveId,
            [FromForm] string content,
            [FromForm] SaveCommentType type = SaveCommentType.Regular)
        {
            if (type == SaveCommentType.Warn && !httpUserInfoService.IsAdmin)
                throw new RqEx("无权操作");
            if (type == SaveCommentType.Rule)
            {
                var ownerId = saveRepo.WithId(saveId).Select(x => x.OwnerUserId).FirstOrDefault();
                var uid = httpUserInfoService.UserInfo.Value.Id;
                if (ownerId != uid)
                    throw new RqEx("无权操作");
            }
            saveCommentRepo.Add(saveId, content, type);
            return true;
        }

        [HttpDelete]
        [UserCheck]
        public bool Delete([FromForm] int id)
        {
            saveCommentRepo.Delete(id);
            return true;
        }

        [HttpPost]
        [UserCheck]
        public bool SetDeprecated([FromForm] int id)
        {
            saveCommentRepo.SetDeprecated(id);
            return true;
        }

        [AllowAnonymous]
        [HttpGet]
        public List<SaveCommentDto> Get(int saveId, int skip = 0, int take = 50)
        {
            return saveCommentRepo.GetBySaveId(saveId, skip, take);
        }

        [HttpGet]
        public List<SaveWarnDto> GetAllWarns(bool mineOnly = true)
        {
            return saveCommentRepo.GetAllWarns(mineOnly);
        }
    }
}
