// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.Collab;
using AARC.WebApi.Utils.Exceptions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using System.Net;
using static System.Net.Mime.MediaTypeNames;

namespace AARC.WebApi.Services.App.ActionFilters
{
    public class ApiExceptionFilter(
        ILogger<ApiExceptionFilter> logger,
        IWebHostEnvironment env
        ): ExceptionFilterAttribute
    {
        public override void OnException(ExceptionContext context)
        {
            // 如果异常没有被处理则进行处理
            if (context.ExceptionHandled == false)
            {
                Exception ex = context.Exception;
                string path = context.HttpContext.Request.Path;
                string method = context.HttpContext.Request.Method;
                if (ex is RequestInvalidException rqex)
                {
                    context.Result = new ContentResult()
                    {
                        Content = rqex.Message,
                        ContentType = Text.Plain,
                        StatusCode = (int)rqex.StatusCode,
                    };
                }
                else if (ex is CollabException cex)
                {
                    context.Result = new ContentResult()
                    {
                        Content = cex.Message,
                        ContentType = Text.Plain,
                        StatusCode = (int)cex.StatusCode,
                    };
                }
                else
                {
                    logger.LogError(ex, "意料外的异常 {Method} {path}", method, path);
                    string? msg = env.IsDevelopment() ? ex.Message : null;
                    context.Result = new ContentResult()
                    {
                        Content = msg,
                        ContentType = Text.Plain,
                        StatusCode = (int)HttpStatusCode.InternalServerError
                    };
                }
            }
            // 设置为true，表示异常已经被处理了
            context.ExceptionHandled = true;
        }
    }
}
