// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json.Nodes;

namespace AARC.Diff.Test;

/// <summary>
/// save.customTools 字段的 diff 专项用例（docs/diy-custom-tool/README.md §9.4 批次 E）。
/// 配置镜像 SaveDiffService.CreateOptions() 的注册项（new KeyedArrayConfig(["customTools"], true)）：
/// 按 id 键控、careAboutOrder = true（与 staStyles/tagStyles 同档——工具列表顺序即工具箱展示顺序）。
/// 通用 keyed 数组机制由 DiffGeneratorKeyedArrayTests 覆盖，本文件只锁 customTools 的字段形态与配置档位。
/// </summary>
public class DiffGeneratorCustomToolsTests
{
    private static DiffOptions Options() => new()
    {
        KeyedArrayConfigs = [new KeyedArrayConfig(["customTools"], true)]
    };

    [Fact]
    public void Diff_CustomTools_CodeModified_RecordsReplace()
    {
        var oldJson = @"{ ""customTools"": [{""id"": 1, ""name"": ""工具A"", ""code"": ""v1""}] }";
        var newJson = @"{ ""customTools"": [{""id"": 1, ""name"": ""工具A"", ""code"": ""v2""}] }";

        var result = DiffGenerator.Diff(oldJson, newJson, Options());

        var toolsDiff = result["customTools"] as JsonObject;
        Assert.NotNull(toolsDiff);
        var replaceArray = toolsDiff["replace"] as JsonArray;
        Assert.NotNull(replaceArray);
        Assert.Single(replaceArray);
        //DiffKeyedObjReplace 形态：{ id, old: {改动字段}, new: {改动字段} }
        var replaced = replaceArray[0] as JsonObject;
        Assert.NotNull(replaced);
        Assert.Equal(1, replaced["id"]?.GetValue<int>());
        Assert.Equal("v1", replaced["old"]?["code"]?.GetValue<string>());
        Assert.Equal("v2", replaced["new"]?["code"]?.GetValue<string>());
        Assert.Null(toolsDiff["add"]);
        Assert.Null(toolsDiff["remove"]);
        Assert.Null(toolsDiff["sequence"]);
    }

    [Fact]
    public void Diff_CustomTools_EntryAddedAndRemoved_RecordsAddAndRemove()
    {
        var oldJson = @"{ ""customTools"": [{""id"": 1, ""name"": ""工具A"", ""code"": ""a""}, {""id"": 2, ""name"": ""工具B"", ""code"": ""b""}] }";
        var newJson = @"{ ""customTools"": [{""id"": 1, ""name"": ""工具A"", ""code"": ""a""}, {""id"": 3, ""name"": ""工具C"", ""code"": ""c""}] }";

        var result = DiffGenerator.Diff(oldJson, newJson, Options());

        var toolsDiff = result["customTools"] as JsonObject;
        Assert.NotNull(toolsDiff);
        var addArray = toolsDiff["add"] as JsonArray;
        Assert.NotNull(addArray);
        Assert.Single(addArray);
        Assert.Equal(3L, addArray[0]?["id"]?.GetValue<long>());
        var removeArray = toolsDiff["remove"] as JsonArray;
        Assert.NotNull(removeArray);
        Assert.Single(removeArray);
        Assert.Equal(2L, removeArray[0]?["id"]?.GetValue<long>());
        Assert.Null(toolsDiff["replace"]);
    }

    [Fact]
    public void Diff_CustomTools_OrderSwapped_RecordsSequence()
    {
        var oldJson = @"{ ""customTools"": [{""id"": 1, ""name"": ""工具A"", ""code"": ""a""}, {""id"": 2, ""name"": ""工具B"", ""code"": ""b""}] }";
        var newJson = @"{ ""customTools"": [{""id"": 2, ""name"": ""工具B"", ""code"": ""b""}, {""id"": 1, ""name"": ""工具A"", ""code"": ""a""}] }";

        var result = DiffGenerator.Diff(oldJson, newJson, Options());

        var toolsDiff = result["customTools"] as JsonObject;
        Assert.NotNull(toolsDiff);
        //顺序变化（内容不变）→ 只记录 sequence，不产生 replace
        var sequence = toolsDiff["sequence"] as JsonObject;
        Assert.NotNull(sequence);
        var oldSeq = sequence["old"] as JsonArray;
        var newSeq = sequence["new"] as JsonArray;
        Assert.NotNull(oldSeq);
        Assert.NotNull(newSeq);
        Assert.Equal([1, 2], oldSeq.Select(x => x?.GetValue<int>()));
        Assert.Equal([2, 1], newSeq.Select(x => x?.GetValue<int>()));
        Assert.Null(toolsDiff["replace"]);
        Assert.Null(toolsDiff["add"]);
        Assert.Null(toolsDiff["remove"]);
    }
}
