// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Utils.Exceptions;

namespace AARC.WebApi.Test.Identities;

/// <summary>
/// 邮箱绑定/改绑：请求验证码（GenerateEmailVerificationCode）与确认绑定（BindEmailWithCode）
/// </summary>
public class UserRepoEmailBindTests : IDisposable
{
    private readonly UserRepoTestHost _host = new();
    public void Dispose() => _host.Dispose();

    [Fact]
    public void RequestCode_NewEmail_StoresHashNotPlaintext()
    {
        var user = _host.AddUser("alice");
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, "alice@qq.com");
        Assert.Equal(6, code.Length);
        // 验证中的邮箱存 MD5 哈希（不含@即未绑定），不存明文
        Assert.NotNull(user.Email);
        Assert.DoesNotContain('@', user.Email);
        Assert.False(user.EmailBinded);
    }

    [Theory]
    [InlineData("alice@gmail.com")]
    [InlineData("alice@random-mail.site")]
    public void RequestCode_NonWhitelistedProvider_Allowed(string email)
    {
        // 白名单仅约束自助转正，不约束绑定
        var user = _host.AddUser("alice");
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, email);
        Assert.Equal(6, code.Length);
    }

    [Fact]
    public void RequestCode_BadFormat_Throws()
    {
        var user = _host.AddUser("alice");
        Assert.Throws<RequestInvalidException>(
            () => _host.Repo.GenerateEmailVerificationCode(user.Id, "not-an-email"));
    }

    [Theory]
    // 对方绑的是无+形式，我方带+：视为同一邮箱
    [InlineData("dup@gmail.com", "dup+tag@gmail.com")]
    // 对方绑的是带+形式，我方无+：同样拒绝
    [InlineData("dup+tag@gmail.com", "dup@gmail.com")]
    // 双方都带+且+前相同
    [InlineData("dup+a@gmail.com", "dup+b@gmail.com")]
    public void RequestCode_PlusTagConflict_Throws(string existingEmail, string requestEmail)
    {
        _host.AddUser("alice", email: existingEmail);
        var bob = _host.AddUser("bob");
        var ex = Assert.Throws<RequestInvalidException>(
            () => _host.Repo.GenerateEmailVerificationCode(bob.Id, requestEmail));
        Assert.Contains("已被占用", ex.Message);
    }

    [Fact]
    public void RequestCode_SameNameDifferentDomain_Allowed()
    {
        _host.AddUser("alice", email: "dup@gmail.com");
        var bob = _host.AddUser("bob");
        var code = _host.Repo.GenerateEmailVerificationCode(bob.Id, "dup@qq.com");
        Assert.Equal(6, code.Length);
    }

    [Fact]
    public void RequestCode_RebindWithoutTypeChangeHistory_Allowed()
    {
        var user = _host.AddUser("alice", email: "old@qq.com");
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, "new@qq.com");
        Assert.Equal(6, code.Length);
    }

    [Fact]
    public void RequestCode_RebindWithTypeChangeHistory_Throws()
    {
        var user = _host.AddUser("alice", email: "old@qq.com");
        _host.AddChangeTypeHistory(user.Id);
        var ex = Assert.Throws<RequestInvalidException>(
            () => _host.Repo.GenerateEmailVerificationCode(user.Id, "new@qq.com"));
        Assert.Contains("解绑", ex.Message);
    }

    [Fact]
    public void ConfirmBind_CorrectCode_BindsPlaintext()
    {
        var user = _host.AddUser("alice");
        _host.LoginAs(user.Id);
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, "alice@qq.com");
        _host.Repo.BindEmailWithCode(user.Id, code, "alice@qq.com");
        Assert.Equal("alice@qq.com", user.Email);
        Assert.True(user.EmailBinded);
    }

    [Fact]
    public void ConfirmBind_WrongCode_Throws()
    {
        var user = _host.AddUser("alice");
        _host.Repo.GenerateEmailVerificationCode(user.Id, "alice@qq.com");
        Assert.Throws<RequestInvalidException>(
            () => _host.Repo.BindEmailWithCode(user.Id, "000000", "alice@qq.com"));
    }

    [Fact]
    public void ConfirmBind_PlusAddress_RoundTripsAsTyped()
    {
        // 含+邮箱原样保存：请求与确认经过同样的规范化（去空白转小写），+后缀保留
        var user = _host.AddUser("alice");
        _host.LoginAs(user.Id);
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, " Alice+Tag@QQ.com ");
        _host.Repo.BindEmailWithCode(user.Id, code, "alice+tag@qq.com");
        Assert.Equal("alice+tag@qq.com", user.Email);
    }

    [Fact]
    public void ConfirmBind_FirstBind_RecordsHistory()
    {
        var user = _host.AddUser("alice");
        _host.LoginAs(user.Id);
        var code = _host.Repo.GenerateEmailVerificationCode(user.Id, "alice@qq.com");
        _host.Repo.BindEmailWithCode(user.Id, code, "alice@qq.com");
        var history = _host.Context.UserHistories.Single(x =>
            x.TargetUserId == user.Id && x.UserHistoryType == UserHistoryType.ChangeEmail);
        Assert.Contains("绑定邮箱", history.Comment);
        Assert.Contains("alice@qq.com", history.Comment);
    }

    [Fact]
    public void ConfirmBind_Rebind_RecordsHistoryAsRebind()
    {
        var user = _host.AddUser("alice", email: "old@qq.com");
        _host.LoginAs(user.Id);
        var code1 = _host.Repo.GenerateEmailVerificationCode(user.Id, "mid@qq.com");
        _host.Repo.BindEmailWithCode(user.Id, code1, "mid@qq.com");
        var code2 = _host.Repo.GenerateEmailVerificationCode(user.Id, "new@qq.com");
        _host.Repo.BindEmailWithCode(user.Id, code2, "new@qq.com");
        var histories = _host.Context.UserHistories
            .Where(x => x.TargetUserId == user.Id && x.UserHistoryType == UserHistoryType.ChangeEmail)
            .OrderBy(x => x.Id)
            .ToList();
        Assert.Equal(2, histories.Count);
        Assert.Contains("绑定邮箱：mid@qq.com", histories[0].Comment);
        Assert.Contains("改绑邮箱：new@qq.com", histories[1].Comment);
    }

    [Fact]
    public void MyEmailInfo_NotBound_ReturnsNullAndNoRebind()
    {
        var user = _host.AddUser("alice");
        _host.LoginAs(user.Id);
        var info = _host.Repo.GetMyEmailInfo();
        Assert.Null(info.MaskedEmail);
        Assert.False(info.CanRebind);
    }

    [Fact]
    public void MyEmailInfo_BoundWithoutTypeChangeHistory_CanRebind()
    {
        var user = _host.AddUser("alice", email: "alice@qq.com");
        _host.LoginAs(user.Id);
        var info = _host.Repo.GetMyEmailInfo();
        Assert.NotNull(info.MaskedEmail);
        Assert.DoesNotContain("alice", info.MaskedEmail); // 已掩码
        Assert.True(info.CanRebind);
    }

    [Fact]
    public void MyEmailInfo_BoundWithTypeChangeHistory_CannotRebind()
    {
        var user = _host.AddUser("alice", email: "alice@qq.com");
        _host.AddChangeTypeHistory(user.Id);
        _host.LoginAs(user.Id);
        var info = _host.Repo.GetMyEmailInfo();
        Assert.NotNull(info.MaskedEmail);
        Assert.False(info.CanRebind);
    }
}
