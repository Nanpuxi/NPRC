// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using Microsoft.AspNetCore.HttpsPolicy;
using Microsoft.Extensions.Options;

namespace AARC.WebApi.Utils;

public static class HttpsRedirectionByConfigExtensions
{
    /// <summary>
    /// 根据 appsettings.json 中的 HttpsRedirection 配置，条件性地启用 HTTPS 重定向。
    /// 默认不启用；启用后可指定跳转状态码（307/308）和目标 HTTPS 端口。
    /// </summary>
    public static WebApplication UseHttpsRedirectionByConfig(this WebApplication app)
    {
        var section = app.Configuration.GetSection("HttpsRedirection");
        var enabled = section.GetValue<bool?>("Enabled") ?? false;
        if (!enabled)
        {
            return app;
        }

        var permanent = section.GetValue<bool?>("Permanent") ?? false;
        var port = section.GetValue<int?>("Port") ?? 443;

        var options = new HttpsRedirectionOptions
        {
            RedirectStatusCode = permanent
                ? StatusCodes.Status308PermanentRedirect
                : StatusCodes.Status307TemporaryRedirect,
            HttpsPort = port
        };

        app.UseMiddleware<HttpsRedirectionMiddleware>(Options.Create(options));
        return app;
    }
}
