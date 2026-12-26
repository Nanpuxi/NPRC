// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AARC.WebApi.Models.Db.Context;
using AARC.WebApi.Models.Db.Context.Specific;
using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Models.DbModels.Saves;
using AARC.WebApi.Repos.Identities;
using AARC.WebApi.Services.App.Email;
using AARC.WebApi.Services.App.HttpAuthInfo;
using AARC.WebApi.Services.Files;
using AARC.WebApi.Services.Identities;
using AARC.WebApi.Services.Saves;
using AutoMapper;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging.Abstractions;


namespace AARC.WebApi.Test.Identities;

/// <summary>
/// UserRepo 测试基座：真实 Sqlite 临时库（跑 migrations 建表）+ 真实 UserRepo 及其依赖，
/// 仅用假的 HttpContext（伪造登录）与 IWebHostEnvironment（指向临时目录）。
/// 每个测试用例一个实例（xUnit 每用例新建测试类），用例间完全隔离。
/// </summary>
public sealed class UserRepoTestHost : IDisposable
{
    private readonly string _tempDir;
    private readonly HttpContextAccessor _httpContextAccessor;
    public AarcSqliteContext Context { get; }
    public UserRepo Repo { get; }
    public EmailConfig EmailConfig { get; }

    public UserRepoTestHost()
    {
        _tempDir = Path.Combine(Path.GetTempPath(), "aarc-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_tempDir);
        Context = new AarcSqliteContext(new AarcContextOptions
        {
            Type = "sqlite",
            ConnStr = $"Data Source={Path.Combine(_tempDir, "test.db")}"
        });
        Context.Database.Migrate();

        _httpContextAccessor = new HttpContextAccessor { HttpContext = new DefaultHttpContext() };
        var userIdProvider = new HttpUserIdProvider(_httpContextAccessor);
        var userInfoService = new HttpUserInfoService(_httpContextAccessor, userIdProvider, Context);
        // 被测路径（绑定/改绑/转正）不经过 IMapper 的任何映射，空配置即可
        var mapper = new MapperConfiguration(_ => { }, NullLoggerFactory.Instance).CreateMapper();
        var userHistoryService = new UserHistoryService(Context, userIdProvider, userInfoService, mapper);
        // NewestSavesCacheService.MigrateForUser 会从 scope 解析 AarcContext。
        // 注册为单例返回同一测试库：scope 释放不会连带 Dispose 单例（注册为 scoped 会被 scope 释放掉）
        var scopeFactory = new ServiceCollection()
            .AddSingleton<AarcContext>(_ => Context)
            .BuildServiceProvider()
            .GetRequiredService<IServiceScopeFactory>();
        var newestSavesCache = new NewestSavesCacheService(scopeFactory);
        var backupService = new SaveBackupFileService(
            new FakeWebHostEnvironment(_tempDir), NullLogger<SaveBackupFileService>.Instance);
        EmailConfig = new EmailConfig();
        Repo = new UserRepo(
            Context, userInfoService, userIdProvider, userHistoryService,
            mapper, newestSavesCache, backupService, EmailConfig);
    }

    /// <summary>
    /// 伪造当前登录用户（UpgradeToMember 记录历史时要求已登录）。
    /// 注意 HttpUserIdProvider 的 Lazy 只求值一次，请在任何 repo 调用前设置
    /// </summary>
    public void LoginAs(int userId)
    {
        var identity = new ClaimsIdentity(
            [new Claim(JwtRegisteredClaimNames.NameId, userId.ToString())], "test");
        _httpContextAccessor.HttpContext!.User = new ClaimsPrincipal(identity);
    }

    public User AddUser(string name, UserType type = UserType.Tourist, string? email = null)
    {
        var user = new User { Name = name, Password = "", Type = type, Email = email };
        Context.Users.Add(user);
        Context.SaveChanges();
        return user;
    }

    /// <summary>直接写入“账号类型变动”历史（等价于曾被转正/封号）</summary>
    public void AddChangeTypeHistory(int userId)
    {
        Context.UserHistories.Add(new UserHistory
        {
            TargetUserId = userId,
            OperatorUserId = userId,
            UserHistoryType = UserHistoryType.ChangeType,
            UserTypeNew = UserType.Member,
            Time = DateTime.Now
        });
        Context.SaveChanges();
    }

    /// <summary>添加满足自助转正条件的存档（5线路40站）</summary>
    public Save AddQualifiedSave(int ownerUserId, int lineCount = 5, int staCount = 40)
    {
        var save = new Save
        {
            Name = "test-save",
            OwnerUserId = ownerUserId,
            LineCount = lineCount,
            StaCount = staCount
        };
        Context.Saves.Add(save);
        Context.SaveChanges();
        return save;
    }

    /// <summary>在备份目录造指定数量的假备份 zip（GetBackupList 只按 *.zip 计数）</summary>
    public void AddBackupZips(int saveId, int count)
    {
        var dir = Path.Combine(_tempDir, SaveBackupFileService.backupFileBaseDir, saveId.ToString());
        Directory.CreateDirectory(dir);
        for (int i = 0; i < count; i++)
            File.WriteAllText(Path.Combine(dir, $"backup{i}.zip"), "fake");
    }

    public void Dispose()
    {
        Context.Dispose();
        try { Directory.Delete(_tempDir, recursive: true); }
        catch { /* 临时目录清理失败不影响测试结果 */ }
    }

    private sealed class FakeWebHostEnvironment(string contentRootPath) : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "AARC.WebApi.Test";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string ContentRootPath { get; set; } = contentRootPath;
        public string EnvironmentName { get; set; } = "Development";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = contentRootPath;
    }
}
