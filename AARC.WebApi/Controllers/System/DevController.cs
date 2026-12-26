// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Services.App.OpenApi;
using AARC.WebApi.Utils;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.System
{
    [ApiController]
    [Route("dev/[action]")]
    public class DevController(
        NSwagTsGenService nSwagTsGenService,
        IWebHostEnvironment env)
        : ControllerBase
    {
        public async Task<string> GenApiTsClient(int writeHere = 0)
        {
            if (!env.IsDevelopment())
                return "仅在开发环境可用";
            var codeLength = await nSwagTsGenService.GenApiTsClient(writeHere != 0);
            return $"生成成功，长度 {codeLength}";
        }

        [RateLimit(120, 120)]
        public int CurrentRequestCount()
        {
            return RequestCounterMiddleware.CurrentRequests;
        }
    }
}
