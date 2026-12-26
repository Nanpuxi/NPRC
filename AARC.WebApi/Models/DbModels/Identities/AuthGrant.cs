// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Models.DbModels.Identities;

/// <summary>
/// 授权
/// </summary>
[Index(nameof(OnId))]
public class AuthGrant : IDbModel, IPrioritizable
{
    public int Id { get; set; }
    /// <summary>
    /// 授权客体类型
    /// </summary>
    public AuthGrantOn On { get; set; }
    /// <summary>
    /// 授权客体Id（当表示“创建者的全局设置”时为0）
    /// </summary>
    public int OnId { get; set; }
    /// <summary>
    /// 授权主体类型
    /// </summary>
    public AuthGrantTo To { get; set; }
    /// <summary>
    /// 授权主体Id（当授权主体是泛指时为0）
    /// </summary>
    public int ToId { get; set; }
    /// <summary>
    /// 授权客体操作类型
    /// </summary>
    public byte Type { get; set; }
    /// <summary>
    /// 允许/拒绝
    /// </summary>
    public bool Flag { get; set; }
    /// <summary>
    /// 用户id（仅在表示“创建者的全局设置”时有值，与OnId必须有且仅有一个有值）
    /// </summary>
    public int UserId { get; set; }
    public byte Priority { get; set; }
    public DateTime LastActive { get; set; }
    public bool Deleted { get; set; }
}

/// <summary>
/// 授权客体类型（约定与<see cref="IOwnable"/>的类型名称对应）
/// </summary>
public enum AuthGrantOn : byte
{
    Unknown = 0,
    Save = 1,
    SaveFolder = 2,
    UserFile = 3
}

/// <summary>
/// 授权主体类型
/// </summary>
public enum AuthGrantTo : byte
{
    Unknown = 0,
    
    /// <summary>
    /// 某个用户
    /// </summary>
    User = 1,
    
    /// <summary>
    /// 某个用户组
    /// </summary>
    UserGroup = 2,
    
    /// <summary>
    /// 所有人（包括未登录的）
    /// </summary>
    All = 10,
    
    /// <summary>
    /// 所有正式用户
    /// </summary>
    AllMembers = 11,
    
    /// <summary>
    /// 所有我关注的（有该设置时，不允许转让客体）
    /// </summary>
    AllOwnerFollowing = 12,
    
    /// <summary>
    /// 所有关注我的（有该设置时，不允许转让客体）
    /// </summary>
    AllOwnerFollowers = 13,
    
    /// <summary>
    /// 画廊
    /// </summary>
    Gallery = 20
}