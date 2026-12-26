// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using Microsoft.AspNetCore.Mvc.Controllers;
using Serilog;
using Serilog.Events;

namespace AARC.WebApi.Services.App.Logging
{
    public static class SerilogService
    {
        public static IServiceCollection AddSerilog(
            this IServiceCollection services, IConfiguration config, IWebHostEnvironment env)
        {
            var logsPath = Path.Combine(env.ContentRootPath, "Logs");
            var outputTemplate = "{Timestamp:HH:mm:ss.fff} [{Level:u3}] {Message:lj}{NewLine}{Exception}";
            var logger = new LoggerConfiguration()
                .ReadFrom.Configuration(config)
                .WriteTo.Debug()
                .WriteTo.Console()
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => e.Level == LogEventLevel.Verbose)
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "verbose-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => e.Level == LogEventLevel.Debug)
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "debug-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => 
                        e.Level == LogEventLevel.Information &&
                        !IsSourceContext(e, "ChatHub"))
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "info-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => 
                        e.Level == LogEventLevel.Information &&
                        IsSourceContext(e, "ChatHub"))
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "hub-info-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => e.Level == LogEventLevel.Warning)
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "warning-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => e.Level == LogEventLevel.Error)
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "error-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .WriteTo.Logger(cfg => cfg
                    .Filter.ByIncludingOnly(e => e.Level == LogEventLevel.Fatal)
                    .WriteTo.File(
                        path: Path.Combine(logsPath, "fatal-.txt"),
                        rollingInterval: RollingInterval.Day,
                        outputTemplate: outputTemplate,
                        shared: true,
                        rollOnFileSizeLimit: true,
                        fileSizeLimitBytes: 500000,
                        retainedFileCountLimit: 60))
                .CreateLogger();
            services.AddSerilog(logger);
            Log.Logger = logger;
            return services;
        }

        private static bool IsSourceContext(LogEvent logEvent, string contains)
        {
            if (!logEvent.Properties.TryGetValue("SourceContext", out var sourceContext))
                return false;
            return sourceContext.ToString().Contains(contains, StringComparison.OrdinalIgnoreCase);
        }

        public static IApplicationBuilder UseSerilog(this IApplicationBuilder app)
        {
            app.UseSerilogRequestLogging(options =>
            {
                options.MessageTemplate 
                    = "HTTP {RequestMethod} by {UserId} {RequestPath}{QueryString}{RequestLength}" +
                    " => code {StatusCode}{ResponseLength} in {Elapsed:0.000}ms";

                options.GetLevel = (httpContext, elapsed, ex) =>
                {
                    if (ex is not null)
                        return LogEventLevel.Error;

                    // 检查 action 上是否有 LogLevelAttribute 特性
                    var endpoint = httpContext.GetEndpoint();
                    var actionDescriptor = endpoint?.Metadata.GetMetadata<ControllerActionDescriptor>();
                    var logLevelAttr = actionDescriptor?.MethodInfo.GetCustomAttributes(typeof(LogLevelAttribute), false)
                        .FirstOrDefault() as LogLevelAttribute;
                    if (logLevelAttr != null)
                        return logLevelAttr.Level;

                    if (elapsed > 3000)
                        return LogEventLevel.Warning;
                    return LogEventLevel.Information;
                };

                options.EnrichDiagnosticContext = (diagnosticContext, httpContext) =>
                {
                    var requestQuery = httpContext.Request.QueryString;
                    diagnosticContext.Set("QueryString", requestQuery);

                    var requestLength = httpContext.Request.ContentLength;
                    var reqLengthText = string.Empty;
                    if (requestLength is long reqLength)
                        reqLengthText = $" with {reqLength} bytes";
                    diagnosticContext.Set("RequestLength", reqLengthText);

                    var responseLength = httpContext.Response.ContentLength;
                    var respLengthText = string.Empty;
                    if (responseLength is long respLength)
                        respLengthText = $" with {respLength} bytes";
                    diagnosticContext.Set("ResponseLength", respLengthText);
                };
            });

            app.UseMiddleware<SerilogUserIdReadingMiddleware>();
            return app;
        }
    }
}
