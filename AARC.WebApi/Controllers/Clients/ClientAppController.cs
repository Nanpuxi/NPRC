// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Services.Clients;
using AARC.WebApi.Utils;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using System.Net;

namespace AARC.WebApi.Controllers.Clients
{
    /// <summary>
    /// 客户端产物（PC 绿色版 zip / PC 安装版 msi / 安卓 apk）下载与信息
    /// </summary>
    [ApiController]
    [Route(ApiConsts.routePattern)]
    [AllowAnonymous]
    [EnableCors(CorsConfigure.clientAppCorsPolicyName)]
    public class ClientAppController(
        ClientAppService clientAppService
        ) : ControllerBase
    {
        private static readonly Dictionary<string, string> contentTypesByExt = new(StringComparer.OrdinalIgnoreCase)
        {
            [".apk"] = "application/vnd.android.package-archive",
            [".msi"] = "application/x-msi",
            [".zip"] = "application/zip",
        };

        /// <summary>
        /// 下载指定类型的最新产物（返回物理文件，同时计一次下载量）
        /// </summary>
        [HttpGet]
        [RateLimit(60, 60)]
        public IActionResult Download(string type)
        {
            var info = clientAppService.GetLatest(type)
                ?? throw new RqEx("未找到该类型的客户端产物", HttpStatusCode.NotFound);
            var path = clientAppService.GetPhysicalPath(info.FileName);
            if (!global::System.IO.File.Exists(path))
                throw new RqEx("客户端产物文件缺失", HttpStatusCode.NotFound);
            clientAppService.RecordDownload(type);
            var contentType = contentTypesByExt.GetValueOrDefault(
                global::System.IO.Path.GetExtension(info.FileName),
                "application/octet-stream");
            return PhysicalFile(path, contentType, info.FileName, enableRangeProcessing: true);
        }

        /// <summary>
        /// 产物元数据列表（由 sync-client-artifacts.mjs 生成）
        /// </summary>
        [HttpGet]
        public List<ClientAppService.ArtifactInfo> Info()
            => clientAppService.GetInfos();

        /// <summary>
        /// 各类型累计下载量（暂不在前端展示）
        /// </summary>
        [HttpGet]
        public Dictionary<string, int> Stats()
            => clientAppService.GetStats();

        /// <summary>
        /// 指定类型最新产物信息（客户端"检查更新"用）
        /// </summary>
        [HttpGet]
        [RateLimit(60, 60)]
        public ClientAppService.ArtifactInfo Latest(string type)
            => clientAppService.GetLatest(type)
                ?? throw new RqEx("未找到该类型的客户端产物", HttpStatusCode.NotFound);
    }
}
