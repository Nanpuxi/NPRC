// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace AARC.WebApi.Services.App.HttpAuthInfo
{
    public class HttpUserIdProvider
    {
        public Lazy<int> UserIdLazy { get; }
        private readonly IHttpContextAccessor _httpContextAccessor;
        public HttpUserIdProvider(IHttpContextAccessor httpContextAccessor)
        {
            UserIdLazy = new(GetUserId);
            _httpContextAccessor = httpContextAccessor;
        }
        private int GetUserId()
        {
            return GetUserIdFrom(_httpContextAccessor.HttpContext?.User);
        }

        /// <summary>
        /// 从已认证的 ClaimsPrincipal 中取用户 Id，未登录返回 0。
        /// 本服务注册为 Scoped，中间件构造函数注入不了，故留静态入口供其复用，保证 uid 判定口径一致。
        /// </summary>
        public static int GetUserIdFrom(ClaimsPrincipal? user)
        {
            if (user is null)
                return 0;
            var idClaim = user.Claims.FirstOrDefault(x
                => x.Type.Contains(JwtRegisteredClaimNames.NameId));
            if (idClaim is null)
                return 0;
            else
            {
                if (int.TryParse(idClaim.Value, out int id))
                    return id;
            }
            return 0;
        }

        /// <summary>
        /// 获取用户Id，未获取到则抛出RqEx
        /// </summary>
        /// <returns>用户Id</returns>
        public int RequireUserId()
        {
            var uid = UserIdLazy.Value;
            if (uid <= 0)
                throw new RqEx("请登录后重试");
            return uid;
        }
    }
}
