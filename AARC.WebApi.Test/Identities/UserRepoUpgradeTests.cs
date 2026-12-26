// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Utils.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Test.Identities;

/// <summary>
/// 自助转正（UpgradeToMember）：各前置条件与白名单校验
/// </summary>
public class UserRepoUpgradeTests : IDisposable
{
    private readonly UserRepoTestHost _host = new();
    public void Dispose() => _host.Dispose();

    /// <summary>造一个满足全部转正条件的用户（qq邮箱已绑定、达标存档、5个备份），并伪造其登录</summary>
    private User MakeQualifiedUser(string email = "alice@qq.com")
    {
        var user = _host.AddUser("alice", email: email);
        var save = _host.AddQualifiedSave(user.Id);
        _host.AddBackupZips(save.Id, 5);
        _host.LoginAs(user.Id);
        return user;
    }

    [Fact]
    public void Upgrade_NotTourist_Throws()
    {
        var user = _host.AddUser("alice", UserType.Member, email: "alice@qq.com");
        _host.LoginAs(user.Id);
        Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
    }

    [Fact]
    public void Upgrade_NoEmail_Throws()
    {
        var user = _host.AddUser("alice");
        _host.LoginAs(user.Id);
        var ex = Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
        Assert.Contains("验证邮箱", ex.Message);
    }

    [Theory]
    [InlineData("alice@gmail.com")]
    [InlineData("alice@163.com")]
    [InlineData("alice@qq.com.evil.com")]
    public void Upgrade_NonWhitelistedEmail_Throws(string email)
    {
        var user = MakeQualifiedUser(email);
        var ex = Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
        Assert.Contains("QQ邮箱", ex.Message);
    }

    [Fact]
    public void Upgrade_NoQualifiedSave_Throws()
    {
        var user = _host.AddUser("alice", email: "alice@qq.com");
        _host.AddQualifiedSave(user.Id, lineCount: 4); // 线路数不足
        _host.LoginAs(user.Id);
        var ex = Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
        Assert.Contains("存档", ex.Message);
    }

    [Fact]
    public void Upgrade_InsufficientBackups_Throws()
    {
        var user = _host.AddUser("alice", email: "alice@qq.com");
        var save = _host.AddQualifiedSave(user.Id);
        _host.AddBackupZips(save.Id, 3);
        _host.LoginAs(user.Id);
        var ex = Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
        Assert.Contains("备份", ex.Message);
    }

    [Fact]
    public void Upgrade_HasChangeTypeHistory_Throws()
    {
        var user = MakeQualifiedUser();
        _host.AddChangeTypeHistory(user.Id);
        var ex = Assert.Throws<RequestInvalidException>(() => _host.Repo.UpgradeToMember(user.Id));
        Assert.Contains("管理员", ex.Message);
    }

    [Fact]
    public void Upgrade_AllQualified_SucceedsAndRecordsHistory()
    {
        var user = MakeQualifiedUser();
        _host.Repo.UpgradeToMember(user.Id);
        Assert.Equal(UserType.Member, user.Type);
        var history = _host.Context.UserHistories.Single(x =>
            x.TargetUserId == user.Id && x.UserHistoryType == UserHistoryType.ChangeType);
        Assert.Equal(UserType.Member, history.UserTypeNew);
        Assert.Contains("自助转正", history.Comment);
    }

    [Fact]
    public void Upgrade_ThenRebindEmail_Throws()
    {
        // 转正产生“账号类型变动”记录后，不再允许自行改绑邮箱
        var user = MakeQualifiedUser();
        _host.Repo.UpgradeToMember(user.Id);
        Assert.Throws<RequestInvalidException>(
            () => _host.Repo.GenerateEmailVerificationCode(user.Id, "new@qq.com"));
    }

    [Fact]
    public void Upgrade_PlusTaggedQqEmail_Allowed()
    {
        // 白名单按域名判定，+后缀不影响
        var user = MakeQualifiedUser("alice+tag@qq.com");
        _host.Repo.UpgradeToMember(user.Id);
        Assert.Equal(UserType.Member, user.Type);
    }
}
