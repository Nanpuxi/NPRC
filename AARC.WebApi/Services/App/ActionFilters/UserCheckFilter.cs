// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Services.App.HttpAuthInfo;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using System.Net;
using AARC.WebApi.Models.DbModels.Enums;

namespace AARC.WebApi.Services.App.ActionFilters
{
    public class UserCheckFilter(
        HttpUserIdProvider httpUserIdProvider,
        HttpUserInfoService httpUserInfoService
        ) : IAsyncResourceFilter
    {
        public UserType Level { get; set; }

        public async Task OnResourceExecutionAsync(
            ResourceExecutingContext context,
            ResourceExecutionDelegate next)
        {
            string? errmsg = null;
            HttpStatusCode errStatus = HttpStatusCode.Forbidden;
            var uid = httpUserIdProvider.UserIdLazy.Value;
            if (uid <= 0)
            {
                // 先检查是否登录
                errmsg = "请登录";
                errStatus = HttpStatusCode.Unauthorized;
            }
            else
            {
                // 若已登录，按等级要求判断怎么检查
                if (Level == UserType.Tourist)
                {
                    // 无等级要求：确保账号存在即可
                    if (!httpUserInfoService.GetUserExist())
                        errmsg = "账号已停用";
                }
                else
                {
                    // 有等级要求：获取用户的等级（如果用户不存在会得到默认值Tourist，必不会通过）
                    UserType level = httpUserInfoService.UserInfo.Value.Type;
                    if (level < Level)
                        errmsg = Level switch
                        {
                            UserType.Admin => "需要管理员身份",
                            UserType.Member => "需要正式用户身份",
                            _ => "权限等级不足",
                        };
                }
            }
            if (errmsg is { })
            {
                // 如果有errmsg，则设置context.Result（造成短路，直接返回响应）
                context.Result = new ContentResult()
                {
                    Content = errmsg,
                    ContentType = "text/plain; charset=utf-8",
                    StatusCode = (int)errStatus,
                };
            }
            else
                await next();
        }
    }

    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
    public class UserCheckAttribute(
        UserType level = UserType.Tourist)
        : Attribute, IFilterFactory
    {
        public bool IsReusable => false;
        public UserType Level { get; set; } = level;

        public IFilterMetadata CreateInstance(IServiceProvider serviceProvider)
        {
            var f = serviceProvider.GetRequiredService<UserCheckFilter>();
            f.Level = Level;
            return f;
        }
    }
}
