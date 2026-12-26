// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using MailKit.Net.Smtp;
using MimeKit;

namespace AARC.WebApi.Services.App.Email
{
    public class EmailService
    {
        private readonly EmailConfig _config;
        private readonly ILogger<EmailService> _logger;
        private int _currentAccountIndex;

        public EmailService(EmailConfig config, ILogger<EmailService> logger)
        {
            _config = config;
            _logger = logger;

            var removedIndexes = _config.RemoveInvalidAccounts();
            if (removedIndexes.Count > 0)
            {
                _logger.LogWarning(
                    "Email 配置中发现并移除了 {Count} 个无效 SMTP 账号，索引: {Indexes}",
                    removedIndexes.Count,
                    string.Join(", ", removedIndexes));
            }
        }

        public async Task SendEmailAsync(
            string to,
            string subject,
            string body,
            bool isHtml = false)
        {
            if (_config.SmtpAccounts.Count == 0)
                throw new RqEx("没有配置任何 SMTP 账号，请联系管理员");

            var startIndex = Interlocked.Increment(ref _currentAccountIndex) % _config.SmtpAccounts.Count;
            var exceptions = new List<Exception>();

            for (int i = 0; i < _config.SmtpAccounts.Count; i++)
            {
                var accountIndex = (startIndex + i) % _config.SmtpAccounts.Count;
                var account = _config.SmtpAccounts[accountIndex];

                try
                {
                    await SendWithAccountAsync(account, to, subject, body, isHtml);
                    return;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex,
                        "SMTP 账号 {Account} ({Server}) 发送邮件失败，尝试下一个账号",
                        account.Account, account.Server);
                    exceptions.Add(ex);
                }
            }

            throw new AggregateException("所有 SMTP 账号均发送失败", exceptions);
        }

        public async Task SendEmailVerificationCodeAsync(
            string to,
            string code)
        {
            var subject = "邮箱确认验证码";
            var body = $"您的邮箱确认验证码是：<b>{code}</b>，请在有效期内使用。";
            await SendEmailAsync(to, subject, body, isHtml: true);
        }

        public async Task SendPasswordResetCodeAsync(
            string to,
            string code)
        {
            var subject = "密码重置验证码";
            var body = $"您正在重置密码，验证码是：<b>{code}</b>。如果并非本人操作，请忽略本邮件。";
            await SendEmailAsync(to, subject, body, isHtml: true);
        }

        private static async Task SendWithAccountAsync(
            SmtpAccount account,
            string to,
            string subject,
            string body,
            bool isHtml)
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(
                string.IsNullOrEmpty(account.SenderName) ? account.Account : account.SenderName,
                string.IsNullOrEmpty(account.SenderAddress) ? account.Account : account.SenderAddress));
            message.To.Add(MailboxAddress.Parse(to));
            message.Subject = subject;

            var textPart = isHtml
                ? new TextPart("html") { Text = body }
                : new TextPart("plain") { Text = body };
            message.Body = textPart;

            using var client = new SmtpClient();
            await client.ConnectAsync(account.Server, account.Port,
                MailKit.Security.SecureSocketOptions.Auto);
            await client.AuthenticateAsync(account.Account, account.Password);
            await client.SendAsync(message);
            await client.DisconnectAsync(true);
        }
    }
}
