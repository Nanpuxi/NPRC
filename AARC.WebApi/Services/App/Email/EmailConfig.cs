// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

namespace AARC.WebApi.Services.App.Email
{
    public class EmailConfig
    {
        public List<SmtpAccount> SmtpAccounts { get; set; } = [];

        /// <summary>
        /// 允许“自助转正”的邮箱域名白名单（不区分大小写，精确匹配域名）。
        /// 仅约束自助转正，不约束绑定与验证码发送。
        /// 不配置或配置为空列表时使用内置名单 <see cref="DefaultSelfUpgradeAllowedDomains"/>。
        /// 注意：前端“转正/绑定邮箱”页面的说明文案与此名单联动
        /// （见 aarc-web/src/pages/identities/SelfUpgradeEmailNotice.vue），改动时请同步
        /// </summary>
        public List<string>? SelfUpgradeAllowedDomains { get; set; }

        /// <summary>
        /// 内置的“自助转正”邮箱域名白名单（目前仅QQ邮箱）
        /// </summary>
        public static readonly IReadOnlyList<string> DefaultSelfUpgradeAllowedDomains =
        [
            "qq.com",
        ];

        /// <summary>
        /// 实际生效的白名单：配置了非空 SelfUpgradeAllowedDomains 时用配置，否则用内置名单
        /// </summary>
        public IReadOnlyCollection<string> EffectiveSelfUpgradeAllowedDomains =>
            SelfUpgradeAllowedDomains is { Count: > 0 } ? SelfUpgradeAllowedDomains : DefaultSelfUpgradeAllowedDomains;

        /// <summary>
        /// 规范化邮箱地址：去空白、转小写、校验基本格式（“+”前不能为空）。
        /// 含“+”的邮箱（plus addressing）原样保留——存储与发信均使用完整地址；
        /// 仅“不允许重复绑定”的查重使用 <see cref="StripPlusTag"/> 剥离“+”后缀比对。
        /// 邮箱作为用户身份键的所有入口都必须经此方法规范化，保证存取一致。
        /// </summary>
        public static string NormalizeAddress(string email)
        {
            email = email.Trim().ToLowerInvariant();
            var atIdx = email.LastIndexOf('@');
            if (atIdx <= 0 || atIdx == email.Length - 1)
                throw new RqEx("邮箱格式不正确");
            if (email.IndexOf('+') == 0)
                throw new RqEx("邮箱格式不正确");
            return email;
        }

        /// <summary>
        /// 剥离邮箱用户名中“+”及其后缀（plus addressing），仅用于查重比对。
        /// 输入应已经过 <see cref="NormalizeAddress"/> 规范化
        /// </summary>
        public static string StripPlusTag(string email)
        {
            var plusIdx = email.IndexOf('+');
            var atIdx = email.LastIndexOf('@');
            if (plusIdx < 0 || plusIdx > atIdx)
                return email;
            return string.Concat(email.AsSpan(0, plusIdx), email.AsSpan(atIdx));
        }

        /// <summary>
        /// 校验邮箱域名是否在“自助转正”白名单内（输入应为已绑定的规范化邮箱）。
        /// 仅用于自助转正，绑定与验证码发送不受白名单约束
        /// </summary>
        public void EnsureSelfUpgradeAllowed(string email)
        {
            var domain = email[(email.LastIndexOf('@') + 1)..];
            if (!EffectiveSelfUpgradeAllowedDomains.Contains(domain, StringComparer.OrdinalIgnoreCase))
                throw new RqEx("目前仅支持QQ邮箱\n请改绑或查看替代方案");
        }

        public List<int> RemoveInvalidAccounts()
        {
            var removedIndexes = new List<int>();
            for (int i = SmtpAccounts.Count - 1; i >= 0; i--)
            {
                var account = SmtpAccounts[i];
                if (string.IsNullOrWhiteSpace(account.Server)
                    || string.IsNullOrWhiteSpace(account.Account)
                    || string.IsNullOrWhiteSpace(account.Password))
                {
                    removedIndexes.Add(i);
                    SmtpAccounts.RemoveAt(i);
                }
            }
            removedIndexes.Reverse();
            return removedIndexes;
        }
    }

    public class SmtpAccount
    {
        public string Server { get; set; } = string.Empty;
        public int Port { get; set; } = 587;
        public string Account { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public string SenderName { get; set; } = string.Empty;
        public string SenderAddress { get; set; } = string.Empty;
    }
}
