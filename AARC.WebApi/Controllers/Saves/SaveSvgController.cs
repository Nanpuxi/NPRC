// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums.AuthGrantTypes;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Repos.Saves;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.App.HttpAuthInfo;
using AARC.WebApi.Services.Files;
using AARC.WebApi.Services.Identities.AuthGrants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.Saves
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class SaveSvgController(
        SaveSvgFileService saveSvgFileService,
        SaveRepo saveRepo,
        AuthGrantCheckService authGrantCheckService,
        HttpUserInfoService httpUserInfoService
        ) : Controller
    {
        /// <summary>
        /// 上传/更新指定存档的SVG文件，每个存档仅保留最新的一份
        /// </summary>
        [HttpPost]
        [UserCheck]
        public bool Upload(int saveId, IFormFile? svg)
        {
            if (svg is null || svg.Length == 0)
                throw new RqEx("请上传SVG文件");

            // 仅所有者或拥有该存档编辑权限的用户可上传
            var uid = httpUserInfoService.UserInfo.Value.Id;
            var isOwner = saveRepo.Existing
                .Any(x => x.Id == saveId && x.OwnerUserId == uid);
            if (!isOwner)
                authGrantCheckService.CheckFor(
                    AuthGrantOn.Save, saveId, (byte)AuthGrantTypeOfSave.Edit, false);

            saveSvgFileService.Write(svg.OpenReadStream(), saveId);
            return true;
        }
    }
}
