// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.App.Authentication;
using AARC.WebApi.Services.App.Config;
using AARC.WebApi.Services.App.Email;
using AARC.WebApi.Services.App.HttpAuthInfo;
using AARC.WebApi.Services.App.Logging;
using AARC.WebApi.Services.App.Mapping;
using AARC.WebApi.Services.App.OpenApi;
using AARC.WebApi.Utils;
using AspNetCore.Proxy;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.ResponseCompression;
using System.IO.Compression;
using AARC.WebApi.Services.App.Turnstile;
using FCloud3.Sso.Audience;
using AARC.WebApi.Services.App.F3Sso;

namespace AARC.WebApi.Services.App
{
    public static class AppServices
    {
        public static IServiceCollection AddAppServices(
            this IServiceCollection services, IConfiguration config, IWebHostEnvironment env)
        {
            services.AddCors(config);
            services.AddSerilog(config, env);
            services.AddJwtService(config);
            services.AddScoped<JwtTokenService>();
            services.AddProxies();
            services.AddControllers(options =>
            {
                options.Filters.Add<ApiExceptionFilter>();
            }).AddNewtonsoftJson(x =>
            {
                x.SerializerSettings.NullValueHandling = Newtonsoft.Json.NullValueHandling.Ignore;
            });
            services.Configure<ApiBehaviorOptions>(opt =>
            {
                opt.SuppressModelStateInvalidFilter = true;
            });
            services.AddResponseCompression();
            services.Configure<BrotliCompressionProviderOptions>(options =>
            {
                options.Level = CompressionLevel.Optimal;
            });
            services.Configure<GzipCompressionProviderOptions>(options =>
            {
                options.Level = CompressionLevel.Optimal;
            });
            services.AddSingleton<IHttpContextAccessor, HttpContextAccessor>();
            services.AddHttpClient();
            services.AddMemoryCache();
            services.AddScoped<HttpUserIdProvider>();
            services.AddScoped<HttpUserInfoService>();
            services.AddScoped<UserCheckFilter>();

            services.AddSingleton<MasterKeyChecker>();
            services.AddNSwagDocument();
            services.AddSingleton<NSwagTsGenService>();
            services.AddSingleton<TurnstileVerifyService>();
            services.AddSingleton(_ =>
                config.GetSection("Email").Get<EmailConfig>() ?? new EmailConfig());
            services.AddSingleton<EmailService>();

            services.AddF3SsoAudience();
            services.AddScoped<IF3SsoSignInHandler, F3SsoSignInHandler>();

            services.SetupAutoMapper(config);
            return services;
        }
    }
}
