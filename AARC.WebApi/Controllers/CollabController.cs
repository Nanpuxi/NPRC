// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.Collab;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.App.HttpAuthInfo;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;

namespace AARC.WebApi.Controllers
{
    /// <summary>
    /// 协作房间的存档快照直传（新成员初始化/重建兜底）：房主优先上传、任何在房成员可兜底上传，成员轮询下载。
    /// 快照可达 MB 级，不走 SignalR（MaximumReceiveMessageSize 限制），走 HTTP。
    /// </summary>
    [Authorize]
    [ApiController]
    public class CollabController(
        CollabRoomManager collabRoomManager,
        HttpUserIdProvider httpUserIdProvider
        ) : Controller
    {
        /// 上传存档快照（正常流程由现任房主上传；房主无存活连接时任何在房成员兜底，§7.1 ③。
        /// Payload 为 LZString 压缩后的 base64；客户端保证水位覆盖快照内容后才上传）
        [HttpPost("/collab/snapshot")]
        [UserCheck]
        [RequestSizeLimit(8 * 1024 * 1024)]
        public bool UploadSnapshot([FromBody] CollabSnapshotUpload upload)
        {
            var uid = httpUserIdProvider.RequireUserId();
            collabRoomManager.UploadSnapshot(uid, upload);
            return true;
        }

        /// 房间成员下载存档快照（仅房间成员；未就绪时 404，调用方轮询）
        [HttpGet("/collab/snapshot")]
        [UserCheck]
        public CollabSnapshotResult DownloadSnapshot(int saveId)
        {
            var uid = httpUserIdProvider.RequireUserId();
            return collabRoomManager.GetSnapshot(saveId, uid)
                ?? throw new RqEx("快照尚未就绪", HttpStatusCode.NotFound);
        }
    }
}
