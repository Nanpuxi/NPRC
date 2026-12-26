// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Repos.Identities;
using AARC.WebApi.Services.App.Authentication;
using AARC.WebApi.Services.App.HttpAuthInfo;
using AARC.WebApi.Services.Identities;
using Microsoft.AspNetCore.Mvc;

namespace AARC.WebApi.Controllers.System
{
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class AuthController(
        UserRepo userRepo,
        UserHistoryService userHistoryService,
        HttpUserInfoService userInfo,
        JwtTokenService jwtTokenService,
        ILogger<AuthController> logger)
        : Controller
    {
        [HttpPost]
        public LoginResponse Login(
            [FromForm] string? username,
            [FromForm] string? password,
            [FromForm] int expireHrs)
        {
            logger.LogInformation("登录请求：{userName}", username);

            if (username is null || password is null)
                throw new RqEx("请填写用户名和密码");
            var u = userRepo.MatchUser(username, password) 
                ?? throw new RqEx("用户名或密码错误");

            string tokenStr = jwtTokenService.GenerateToken(u.Id, expireHrs);
            logger.LogInformation("[{userId}]{username}登录成功", u.Id, username);
            userHistoryService.RecordLogin(u.Id);
            return new LoginResponse(tokenStr);
        }
        [HttpGet]
        public HttpUserInfo Info()
        {
            return userInfo.UserInfo.Value;
        }

        public class LoginResponse(string token)
        {
            public string Token { get; } = token;
        }
    }
}
