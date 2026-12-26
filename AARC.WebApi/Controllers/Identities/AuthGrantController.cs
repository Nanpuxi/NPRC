// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums.AuthGrantTypes;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Repos.Identities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.Identities
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class AuthGrantController(
        AuthGrantRepo authGrantRepo
    ) : Controller
    {
        [HttpGet]
        public List<AuthGrant> Load(AuthGrantOn on, int onId, byte type)
        {
            return authGrantRepo.LoadAuthGrants(on, onId, type);
        }

        [HttpPost]
        public bool Create([FromBody]AuthGrant item)
        {
            authGrantRepo.CreateAuthGrant(item);
            return true;
        }

        [HttpPost]
        public bool SetPriorities(AuthGrantOn on, int onId, byte type, [FromBody]List<int> ids)
        {
            authGrantRepo.SetAuthGrantPriorities(on, onId, type, ids);
            return true;
        }

        [HttpDelete]
        public bool Remove(AuthGrant item)
        {
            authGrantRepo.RemoveAuthGrant(item);
            return true;
        }

        /// <summary>
        /// 为了确保前端生成 AuthGrantType 有关enum类型
        /// </summary>
        [HttpGet]
        public bool Types(AuthGrantTypeOfSave t0, AuthGrantTypeOfUserFile t1) => true;
    }
}