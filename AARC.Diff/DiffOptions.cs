// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json;
using System.Text.Json.Nodes;

namespace AARC.Diff;

public class DiffOptions
{
    public List<KeyedArrayConfig>? KeyedArrayConfigs { get; set; }
    public List<LongArrayConfig>? LongArrayConfigs { get; set; }

    public KeyedArrayConfig? IsKeyedArrayConfig(string[] path)
        => KeyedArrayConfigs?.FirstOrDefault(config => IsPathSame(config.TargetPath, path));
    public LongArrayConfig? IsLongArrayConfig(string[] path)
        => LongArrayConfigs?.FirstOrDefault(config => IsPathSame(config.TargetPath, path));

    private static bool IsPathSame(string[] path0, string[] path1)
    {   
        if (path0.Length != path1.Length)  return false;
        return path0.AsSpan().SequenceEqual(path1);
    }
}

public class ArrayConfig(string[] targetPath)
{
    public string[] TargetPath { get; set; } = targetPath;
}

public class KeyedArrayConfig(string[] targetPath, bool careAboutOrder) : ArrayConfig(targetPath)
{
    public bool CareAboutOrder { get; set; } = careAboutOrder;
}

public class LongArrayConfig(string[] targetPath, Func<JsonElement, string> equalityMarkSelector) : ArrayConfig(targetPath)
{
    public Func<JsonElement, string> EqualityMarkSelector { get; set; } = equalityMarkSelector;
}