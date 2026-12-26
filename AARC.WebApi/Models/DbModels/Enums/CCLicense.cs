// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

namespace AARC.WebApi.Models.DbModels.Enums;

/// <summary>
/// 作品的CreativeCommons许可证
/// </summary>
public enum CcLicense:byte
{
    /// <summary>
    /// 默认（默认为NoRepost，可以覆盖）
    /// </summary>
    Default = 0, 
    
    /// <summary>
    /// 禁止转载和改编
    /// </summary>
    NoRepost = 1,
    
    /// <summary>
    /// 转载必须带上作者名
    /// </summary>
    By = 2,
    
    /// <summary>
    /// 转载必须带上作者名；若对作品进行改编，新作品必须使用与本作品完全相同的CC许可证发布
    /// </summary>
    BySa = 3,
    
    /// <summary>
    /// 转载必须带上作者名；禁止用于商业用途
    /// </summary>
    ByNc = 4,
    
    /// <summary>
    /// 转载必须带上作者名；禁止修改或创建衍生作品
    /// </summary>
    ByNd = 5,
    
    /// <summary>
    /// 转载必须带上作者名；禁止用于商业用途；若对作品进行改编，新作品必须使用与本作品完全相同的CC许可证发布
    /// </summary>
    ByNcSa = 6,
    
    /// <summary>
    /// 转载必须带上作者名；禁止用于商业用途；禁止修改或创建衍生作品
    /// </summary>
    ByNcNd = 7,
    
    /// <summary>
    /// 作者放弃一切权利，将作品完全奉献给公有领域，使用者无需署名，可自由使用于任何目的
    /// </summary>
    Cc0 = 8
}