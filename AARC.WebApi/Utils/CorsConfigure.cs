// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

namespace AARC.WebApi.Utils
{
    public static class CorsConfigure
    {
        public const string corsPolicyName = "aarcCors";
        // 客户端产物信息/下载专用：纯匿名公开接口（无 cookie），供 tauri 本地版（tauri://localhost）、
        // 浏览器 dev 等任意异源环境调用（检查更新、跳转下载页），故允许任意来源
        public const string clientAppCorsPolicyName = "clientAppCors";
        public static IServiceCollection AddCors(this IServiceCollection services, IConfiguration config)
        {
            var originsConfig = config.GetSection("Cors:Origins");
            var origins = new List<string>();
            originsConfig.Bind(origins);
            services.AddCors(options =>
            {
                options.AddPolicy(corsPolicyName, b =>
                {
                    b.WithOrigins([.. origins])
                        .AllowAnyMethod()
                        .AllowAnyHeader()
                        .AllowCredentials();
                });
                options.AddPolicy(clientAppCorsPolicyName, b =>
                {
                    b.AllowAnyOrigin()
                        .AllowAnyMethod()
                        .AllowAnyHeader();
                });
            });
            return services;
        }
        public static WebApplication UseConfiguredCors(this WebApplication app)
        {
            app.UseCors(corsPolicyName);
            return app;
        }
    }
}
