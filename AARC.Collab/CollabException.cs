// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Net;

namespace AARC.Collab;

/// <summary>
/// 协作请求非法（房间不存在、非成员、人数已满、前缀耗尽等）。
/// 与 AARC.WebApi 的 RequestInvalidException 同形，由 ApiExceptionFilter 映射为 HTTP 状态码；
/// SignalR 侧异常消息原样透传给调用方客户端。
/// </summary>
public class CollabException(
    string? msg = null,
    HttpStatusCode statusCode = HttpStatusCode.Forbidden
) : Exception(msg ?? "未知错误")
{
    public HttpStatusCode StatusCode { get; set; } = statusCode;
}
