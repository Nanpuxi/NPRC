// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.ComponentModel.DataAnnotations;
using AARC.WebApi.Models.DbModels.Enums;
using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Models.DbModels.Identities
{
    [Index(nameof(Name))]
    public class User : IDbModel
    {
        public int Id { get; set; }
        [MaxLength(nameMaxLength)]
        public required string Name { get; set; }
        [MaxLength(32)]
        public required string Password { get; set; }
        [MaxLength(emailMaxLength)]
        public string? Email { get; set; }
        public UserType Type { get; set; }
        public int AvatarUserFileId { get; set; }
        [MaxLength(introMaxLength)]
        public string? Intro { get; set; }
        public CcLicense CcLicense { get; set; }
        /// <summary>
        /// 密码重置问题
        /// </summary>
        [MaxLength(passwordResetQuestionMaxLength)]
        public string? PasswordResetQuestion { get; set; }
        /// <summary>
        /// 密码重置问题的答案
        /// </summary>
        [MaxLength(passwordResetAnswerMaxLength)]
        public string? PasswordResetAnswer { get; set; }
        public int SelectedFolderId { get; set; }
        /// <summary>
        /// 外部身份源对该用户的唯一标识（例如 OIDC 的 sub / 主应用用户 GUID）
        /// </summary>
        [MaxLength(externalSubjectIdMaxLength)]
        public string? ExternalSubjectId { get; set; }
        /// <summary>
        /// 外部身份源的 Issuer / 身份提供方标识
        /// </summary>
        [MaxLength(externalIssuerMaxLength)]
        public string? ExternalIssuer { get; set; }
        public DateTime LastActive { get; set; }
        public bool Deleted { get; set; }

        public bool EmailBinded => Email is not null && Email.Contains('@');

        public const int nameMaxLength = 16;
        public const int emailMaxLength = 64;
        public const int introMaxLength = 128;
        public const int passwordResetQuestionMaxLength = 32;
        public const int passwordResetAnswerMaxLength = 16;
        public const int externalSubjectIdMaxLength = 256;
        public const int externalIssuerMaxLength = 128;
    }
}
