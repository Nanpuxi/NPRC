// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Services.App.Email;
using AARC.WebApi.Utils.Exceptions;

namespace AARC.WebApi.Test.Email;

public class EmailConfigTests
{
    [Theory]
    [InlineData("Foo@QQ.com", "foo@qq.com")]
    [InlineData("  foo@163.com  ", "foo@163.com")]
    public void NormalizeAddress_TrimAndLower(string input, string expected)
    {
        Assert.Equal(expected, EmailConfig.NormalizeAddress(input));
    }

    [Theory]
    [InlineData("foo+tag@gmail.com", "foo+tag@gmail.com")]
    [InlineData("foo+a+b@gmail.com", "foo+a+b@gmail.com")]
    [InlineData("foo@gmail.com", "foo@gmail.com")]
    public void NormalizeAddress_KeepsPlusTag(string input, string expected)
    {
        Assert.Equal(expected, EmailConfig.NormalizeAddress(input));
    }

    [Theory]
    [InlineData("foo+tag@gmail.com", "foo@gmail.com")]
    [InlineData("foo+a+b@gmail.com", "foo@gmail.com")]
    [InlineData("foo@gmail.com", "foo@gmail.com")]
    public void StripPlusTag_RemovesTag(string input, string expected)
    {
        Assert.Equal(expected, EmailConfig.StripPlusTag(input));
    }

    [Theory]
    [InlineData("not-an-email")]
    [InlineData("@gmail.com")]
    [InlineData("foo@")]
    [InlineData("+tag@gmail.com")]
    [InlineData("")]
    public void NormalizeAddress_BadFormat_Throws(string input)
    {
        Assert.Throws<RequestInvalidException>(() => EmailConfig.NormalizeAddress(input));
    }

    [Theory]
    [InlineData("foo@qq.com")]
    [InlineData("foo+tag@qq.com")]
    [InlineData("FOO@QQ.COM")]
    public void EnsureSelfUpgradeAllowed_QqMail_Passes(string input)
    {
        var config = new EmailConfig();
        config.EnsureSelfUpgradeAllowed(EmailConfig.NormalizeAddress(input));
    }

    [Theory]
    [InlineData("foo@gmail.com")]
    [InlineData("foo@random-mail.site")]
    [InlineData("foo@qq.com.evil.com")]
    public void EnsureSelfUpgradeAllowed_NonQqMail_Throws(string input)
    {
        var config = new EmailConfig();
        Assert.Throws<RequestInvalidException>(
            () => config.EnsureSelfUpgradeAllowed(EmailConfig.NormalizeAddress(input)));
    }

    [Fact]
    public void EnsureSelfUpgradeAllowed_CustomList_ReplacesDefaults()
    {
        var config = new EmailConfig { SelfUpgradeAllowedDomains = ["example.com"] };
        config.EnsureSelfUpgradeAllowed("foo@example.com");
        Assert.Throws<RequestInvalidException>(() => config.EnsureSelfUpgradeAllowed("foo@qq.com"));
    }

    [Fact]
    public void EnsureSelfUpgradeAllowed_EmptyCustomList_FallsBackToDefaults()
    {
        var config = new EmailConfig { SelfUpgradeAllowedDomains = [] };
        config.EnsureSelfUpgradeAllowed("foo@qq.com");
    }
}
