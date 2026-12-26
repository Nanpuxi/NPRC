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

namespace AARC.WebApi.Models.DbModels.Identities;

[Index(nameof(TargetUserId))]
[Index(nameof(OperatorUserId))]
public class UserHistory
{
    public int Id { get; set; }
    public int TargetUserId { get; set; }
    public int OperatorUserId { get; set; }
    public UserHistoryType UserHistoryType { get; set; }
    public UserType UserTypeNew { get; set; }
    public int UserCreditDelta { get; set; }
    [MaxLength(commentMaxLength)]
    public string? Comment { get; set; }
    public DateTime Time { get; set; }
    
    public const int commentMaxLength = 128;
}

public enum UserHistoryType:byte
{
    Unknown = 0,
    Register = 1,
    Login = 2,
    ChangeType = 3,
    ChangeNameOrPassword = 4,
    ChangeCredit = 5,
    ChangeEmail = 6
}