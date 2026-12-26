// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json;
using System.Text.Json.Nodes;

namespace AARC.Diff.Test;

public class DiffGeneratorObjectTests
{
    [Fact]
    public void Diff_Object_SameProperties_NoDiff()
    {
        // Arrange
        var oldJson = @"{ ""name"": ""A"", ""value"": 1 }";
        var newJson = @"{ ""name"": ""A"", ""value"": 1 }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert - 属性值相同，不产生差异
        Assert.Empty(result.AsObject());
    }

    [Fact]
    public void Diff_Object_PropertyModified_RecordsOldNew()
    {
        // Arrange
        var oldJson = @"{ ""name"": ""A"", ""value"": 1 }";
        var newJson = @"{ ""name"": ""A"", ""value"": 2 }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var valueDiff = result["value"] as JsonObject;
        Assert.NotNull(valueDiff);
        Assert.Equal(1, valueDiff["old"]?.GetValue<long>());
        Assert.Equal(2, valueDiff["new"]?.GetValue<long>());
        
        // name 没有变化
        Assert.Null(result["name"]);
    }

    [Fact]
    public void Diff_Object_MultiplePropertiesModified_RecordsAllChanges()
    {
        // Arrange
        var oldJson = @"{ ""a"": 1, ""b"": 2, ""c"": 3 }";
        var newJson = @"{ ""a"": 10, ""b"": 2, ""c"": 30 }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert - a 和 c 变化，b 不变
        Assert.NotNull(result["a"]);
        Assert.Null(result["b"]);
        Assert.NotNull(result["c"]);
        
        var aDiff = result["a"] as JsonObject;
        Assert.Equal(1, aDiff?["old"]?.GetValue<long>());
        Assert.Equal(10, aDiff?["new"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_PropertyRemoved_RecordsOldValue()
    {
        // Arrange
        var oldJson = @"{ ""name"": ""A"", ""value"": 1 }";
        var newJson = @"{ ""name"": ""A"" }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var valueDiff = result["value"] as JsonObject;
        Assert.NotNull(valueDiff);
        Assert.Equal(1, valueDiff["old"]?.GetValue<long>());
        Assert.Null(valueDiff["new"]);
    }

    [Fact]
    public void Diff_Object_PropertyAdded_RecordsNewValue()
    {
        // Arrange
        var oldJson = @"{ ""name"": ""A"" }";
        var newJson = @"{ ""name"": ""A"", ""value"": 1 }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var valueDiff = result["value"] as JsonObject;
        Assert.NotNull(valueDiff);
        Assert.Null(valueDiff["old"]);
        Assert.Equal(1, valueDiff["new"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_NestedObject_RecordsNestedChanges()
    {
        // Arrange
        var oldJson = @"{ ""data"": { ""x"": 1, ""y"": 2 } }";
        var newJson = @"{ ""data"": { ""x"": 10, ""y"": 2 } }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var xDiff = result["data/x"] as JsonObject;
        Assert.NotNull(xDiff);
        Assert.Equal(1, xDiff["old"]?.GetValue<long>());
        Assert.Equal(10, xDiff["new"]?.GetValue<long>());
        
        // y 没有变化
        Assert.Null(result["data/y"]);
    }

    [Fact]
    public void Diff_Object_DeeplyNestedObject_RecordsAllLevelChanges()
    {
        // Arrange
        var oldJson = @"{ ""level1"": { ""level2"": { ""value"": 1 } } }";
        var newJson = @"{ ""level1"": { ""level2"": { ""value"": 2 } } }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var valueDiff = result["level1/level2/value"] as JsonObject;
        Assert.NotNull(valueDiff);
        Assert.Equal(1, valueDiff["old"]?.GetValue<long>());
        Assert.Equal(2, valueDiff["new"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_NestedObjectRemoved_RecordsOldValue()
    {
        // Arrange
        var oldJson = @"{ ""data"": { ""x"": 1 } }";
        var newJson = @"{ }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var dataDiff = result["data"] as JsonObject;
        Assert.NotNull(dataDiff);
        Assert.NotNull(dataDiff["old"]);
        Assert.Null(dataDiff["new"]);
        
        var oldData = dataDiff["old"] as JsonObject;
        Assert.NotNull(oldData);
        Assert.Equal(1, oldData["x"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_NestedObjectAdded_RecordsNewValue()
    {
        // Arrange
        var oldJson = @"{ }";
        var newJson = @"{ ""data"": { ""x"": 1 } }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var dataDiff = result["data"] as JsonObject;
        Assert.NotNull(dataDiff);
        Assert.Null(dataDiff["old"]);
        Assert.NotNull(dataDiff["new"]);
        
        var newData = dataDiff["new"] as JsonObject;
        Assert.NotNull(newData);
        Assert.Equal(1, newData["x"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_NonObjectInput_ThrowsException()
    {
        // Arrange
        var oldJson = @"[1, 2, 3]";
        var newJson = @"{ ""name"": ""A"" }";
        var options = new DiffOptions();

        // Act & Assert
        Assert.Throws<DiffException>(() => DiffGenerator.Diff(oldJson, newJson, options));
    }

    [Fact]
    public void Diff_Object_MixedTypesInProperties_RecordsChanges()
    {
        // Arrange - 属性类型发生变化
        var oldJson = @"{ ""value"": 123 }";
        var newJson = @"{ ""value"": ""string"" }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var valueDiff = result["value"] as JsonObject;
        Assert.NotNull(valueDiff);
        Assert.Equal(123, valueDiff["old"]?.GetValue<long>());
        Assert.Equal("string", valueDiff["new"]?.GetValue<string>());
    }

    [Fact]
    public void Diff_Object_EmptyObjectToEmptyObject_NoDiff()
    {
        // Arrange
        var oldJson = @"{ }";
        var newJson = @"{ }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        Assert.Empty(result.AsObject());
    }

    [Fact]
    public void Diff_Object_ComplexNestedStructure_RecordsAllChanges()
    {
        // Arrange
        var oldJson = @"{
            ""user"": {
                ""name"": ""Alice"",
                ""settings"": {
                    ""theme"": ""dark"",
                    ""notifications"": true
                }
            }
        }";
        var newJson = @"{
            ""user"": {
                ""name"": ""Bob"",
                ""settings"": {
                    ""theme"": ""light"",
                    ""notifications"": true
                }
            }
        }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var nameDiff = result["user/name"] as JsonObject;
        Assert.NotNull(nameDiff);
        Assert.Equal("Alice", nameDiff["old"]?.GetValue<string>());
        Assert.Equal("Bob", nameDiff["new"]?.GetValue<string>());
        
        var themeDiff = result["user/settings/theme"] as JsonObject;
        Assert.NotNull(themeDiff);
        Assert.Equal("dark", themeDiff["old"]?.GetValue<string>());
        Assert.Equal("light", themeDiff["new"]?.GetValue<string>());
        
        // notifications 没有变化
        Assert.Null(result["user/settings/notifications"]);
    }

    [Fact]
    public void Diff_Object_StyleParamsFields_RecordsChanges()
    {
        // diy-style-params：控制点 staStyleParams / 文字标签 tagStyleParams
        // 是普通标量字典（number/boolean/string），应走通用对象 diff——
        // 修改记 old/new、新增只记 new、删除只记 old。
        // Arrange
        var oldJson = @"{
            ""staStyleParams"": { ""ringWidth"": 3, ""showHalo"": true },
            ""tagStyleParams"": { ""badgeText"": ""A"" }
        }";
        var newJson = @"{
            ""staStyleParams"": { ""ringWidth"": 5, ""accent"": ""#e02020"" },
            ""tagStyleParams"": { }
        }";
        var options = new DiffOptions();

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var ringWidthDiff = result["staStyleParams/ringWidth"] as JsonObject;
        Assert.NotNull(ringWidthDiff);
        Assert.Equal(3L, ringWidthDiff["old"]?.GetValue<long>());
        Assert.Equal(5L, ringWidthDiff["new"]?.GetValue<long>());

        // showHalo 被删除
        var showHaloDiff = result["staStyleParams/showHalo"] as JsonObject;
        Assert.NotNull(showHaloDiff);
        Assert.True(showHaloDiff["old"]?.GetValue<bool>());
        Assert.Null(showHaloDiff["new"]);

        // accent 新增
        var accentDiff = result["staStyleParams/accent"] as JsonObject;
        Assert.NotNull(accentDiff);
        Assert.Null(accentDiff["old"]);
        Assert.Equal("#e02020", accentDiff["new"]?.GetValue<string>());

        // badgeText 被删除
        var badgeDiff = result["tagStyleParams/badgeText"] as JsonObject;
        Assert.NotNull(badgeDiff);
        Assert.Equal("A", badgeDiff["old"]?.GetValue<string>());
        Assert.Null(badgeDiff["new"]);
    }

    [Fact]
    public void Diff_Object_LeveledStyleParamsFields_RecordsChanges()
    {
        // diy-sta-style 参数分层（2026-11-10 批次 A2）：Line/LineGroup 的
        // staStyleParams 与点级同为普通标量字典——在 keyed 数组元素上作为
        // 整体属性记录 old/new（DiffKeyedObjReplace 逐属性深对比）。
        // Arrange
        var oldJson = @"{
            ""lines"": [
                { ""id"": 11, ""staStyleParams"": { ""ringWidth"": 3 } },
                { ""id"": 12 }
            ],
            ""lineGroups"": [
                { ""id"": 1, ""staStyleParams"": { ""accent"": ""#e02020"" } }
            ]
        }";
        var newJson = @"{
            ""lines"": [
                { ""id"": 11, ""staStyleParams"": { ""ringWidth"": 5, ""showHalo"": true } },
                { ""id"": 12, ""staStyleParams"": { ""badge"": ""A"" } }
            ],
            ""lineGroups"": [
                { ""id"": 1 }
            ]
        }";
        var options = new DiffOptions
        {
            KeyedArrayConfigs = [new KeyedArrayConfig(["lines"], false), new KeyedArrayConfig(["lineGroups"], false)]
        };

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var linesReplace = (result["lines"] as JsonObject)?["replace"] as JsonArray;
        Assert.NotNull(linesReplace);
        Assert.Equal(2, linesReplace.Count);

        // 线路 11：staStyleParams 整体属性变化（修改 + 新增键都在 new 侧整对象里）
        var line11 = linesReplace.First(n => n?["id"]?.GetValue<int>() == 11);
        Assert.Equal(3L, line11?["old"]?["staStyleParams"]?["ringWidth"]?.GetValue<long>());
        Assert.Equal(5L, line11?["new"]?["staStyleParams"]?["ringWidth"]?.GetValue<long>());
        Assert.True(line11?["new"]?["staStyleParams"]?["showHalo"]?.GetValue<bool>());

        // 线路 12：整条 staStyleParams 新增（无 old 侧）
        var line12 = linesReplace.First(n => n?["id"]?.GetValue<int>() == 12);
        Assert.Null(line12?["old"]);
        Assert.Equal("A", line12?["new"]?["staStyleParams"]?["badge"]?.GetValue<string>());

        // 组 1：staStyleParams 整体删除（无 new 侧）
        var groupsReplace = (result["lineGroups"] as JsonObject)?["replace"] as JsonArray;
        Assert.NotNull(groupsReplace);
        var group1 = Assert.Single(groupsReplace);
        Assert.Equal(1, group1?["id"]?.GetValue<int>());
        Assert.Equal("#e02020", group1?["old"]?["staStyleParams"]?["accent"]?.GetValue<string>());
        Assert.Null(group1?["new"]);
    }

    [Fact]
    public void Diff_Object_LeveledChainFields_RecordsChanges()
    {
        // diy-sta-style 多粒度级联（2026-11-09 批次 A）：点/线/组的
        // staStyleChain（字符串数组）/ staStyleChainScopes / staStyleChainSpread
        // （字典）/ staStylePriority（标量）为普通可选字段，走通用对象 diff——
        // keyed 数组元素上作为整体属性记录 old/new。
        // Arrange
        var oldJson = @"{
            ""points"": [
                { ""id"": 1, ""staStyleChain"": [""res:5""], ""staStyleChainScopes"": { ""res:5"": { ""cluster"": false } } }
            ],
            ""lines"": [
                { ""id"": 11, ""staStyleChain"": [""res:5""], ""staStylePriority"": 3, ""staStyleChainSpread"": { ""res:5"": ""cluster"" } }
            ]
        }";
        var newJson = @"{
            ""points"": [
                { ""id"": 1, ""staStyleChain"": [""res:6""], ""staStyleChainScopes"": { ""res:5"": { } } }
            ],
            ""lines"": [
                { ""id"": 11, ""staStyleChain"": [""res:5"", ""res:7""], ""staStylePriority"": 10, ""staStyleChainSpread"": { ""res:5"": ""link"" } }
            ]
        }";
        var options = new DiffOptions
        {
            KeyedArrayConfigs = [new KeyedArrayConfig(["points"], false), new KeyedArrayConfig(["lines"], false)]
        };

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert
        var pointsReplace = (result["points"] as JsonObject)?["replace"] as JsonArray;
        Assert.NotNull(pointsReplace);
        var pt1 = Assert.Single(pointsReplace);
        // 点 1：链整体属性变化（old/new 各为整数组）
        Assert.Equal("res:5", pt1?["old"]?["staStyleChain"]?[0]?.GetValue<string>());
        Assert.Equal("res:6", pt1?["new"]?["staStyleChain"]?[0]?.GetValue<string>());
        // scopes 字典整体属性变化
        Assert.False(pt1?["old"]?["staStyleChainScopes"]?["res:5"]?["cluster"]?.GetValue<bool>());
        Assert.NotNull(pt1?["new"]?["staStyleChainScopes"]);

        var linesReplace = (result["lines"] as JsonObject)?["replace"] as JsonArray;
        Assert.NotNull(linesReplace);
        var line11 = Assert.Single(linesReplace);
        // 线路 11：链追加条目
        Assert.Single(line11?["old"]?["staStyleChain"] as JsonArray ?? []);
        Assert.Equal(2, (line11?["new"]?["staStyleChain"] as JsonArray)?.Count);
        // 优先级标量变化
        Assert.Equal(3L, line11?["old"]?["staStylePriority"]?.GetValue<long>());
        Assert.Equal(10L, line11?["new"]?["staStylePriority"]?.GetValue<long>());
        // spread 字典变化
        Assert.Equal("cluster", line11?["old"]?["staStyleChainSpread"]?["res:5"]?.GetValue<string>());
        Assert.Equal("link", line11?["new"]?["staStyleChainSpread"]?["res:5"]?.GetValue<string>());
    }

    [Fact]
    public void Diff_Object_LineGroupDefaultStyleChain_RecordsChanges()
    {
        // config.lineGroupDefault.staStyleChain（默认分组的车站样式链，2026-11-11，
        // config.ts DefaultLineGroupStyle）：config 按普通对象递归 diff，嵌套的字符串数组
        // 须注册 LongArrayConfig（SaveDiffService.CreateOptions 的
        // ["config","lineGroupDefault","staStyleChain"]），否则命中短数组兜底抛 DiffException
        // Arrange
        var oldJson = @"{
            ""config"": {
                ""lineGroupDefault"": {
                    ""staStyleChain"": [""res:1"", ""res:2""],
                    ""staStylePriority"": 0
                }
            }
        }";
        var newJson = @"{
            ""config"": {
                ""lineGroupDefault"": {
                    ""staStyleChain"": [""res:1"", ""res:3""],
                    ""staStylePriority"": 5
                }
            }
        }";
        var options = new DiffOptions
        {
            LongArrayConfigs = [new LongArrayConfig(["config", "lineGroupDefault", "staStyleChain"], x => x.ToString())]
        };

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert - 链路径是 "config/lineGroupDefault/staStyleChain"：res:2 移除、res:3 新增
        var chainDiff = result["config/lineGroupDefault/staStyleChain"] as JsonObject;
        Assert.NotNull(chainDiff);
        var removed = Assert.Single(chainDiff["remove"] as JsonArray ?? []);
        Assert.Equal("res:2", removed?.GetValue<string>());
        var added = Assert.Single(chainDiff["add"] as JsonArray ?? []);
        Assert.Equal("res:3", added?.GetValue<string>());
        Assert.Null(chainDiff["replace"]);
        // 同对象的标量字段照常记录 old/new
        Assert.Equal(0L, result["config/lineGroupDefault/staStylePriority"]?["old"]?.GetValue<long>());
        Assert.Equal(5L, result["config/lineGroupDefault/staStylePriority"]?["new"]?.GetValue<long>());
    }

    [Fact]
    public void Diff_Object_LineGroupDefaultStyleChain_WithoutConfig_Throws()
    {
        // 未注册 LongArrayConfig 时，config.lineGroupDefault.staStyleChain 是长度非2的
        // 字符串数组，触发短数组兜底的 DiffException——即线上观察到的"创建存档diff失败"
        // Arrange
        var oldJson = @"{ ""config"": { ""lineGroupDefault"": { ""staStyleChain"": [""res:1""] } } }";
        var newJson = @"{ ""config"": { ""lineGroupDefault"": { ""staStyleChain"": [""res:1"", ""res:2""] } } }";
        var options = new DiffOptions();

        // Act & Assert
        Assert.Throws<DiffException>(() => DiffGenerator.Diff(oldJson, newJson, options));
    }

    [Fact]
    public void Diff_Object_LineGroupDefaultTagStyleChain_RecordsChanges()
    {
        // config.lineGroupDefault.tagStyleChain（默认分组的标签样式链，2026-11-29 标签样式
        // 级联，config.ts DefaultLineGroupStyle）：与 staStyleChain 同口径，须注册
        // LongArrayConfig（SaveDiffService.CreateOptions 的
        // ["config","lineGroupDefault","tagStyleChain"]），否则命中短数组兜底抛 DiffException。
        // Line/LineGroup 的 tagStyleChain 在键控数组元素内部，走 keyed obj replace 无需注册
        // Arrange
        var oldJson = @"{
            ""config"": {
                ""lineGroupDefault"": {
                    ""tagStyleChain"": [""res:1"", ""res:2""]
                }
            }
        }";
        var newJson = @"{
            ""config"": {
                ""lineGroupDefault"": {
                    ""tagStyleChain"": [""res:1"", ""res:3""]
                }
            }
        }";
        var options = new DiffOptions
        {
            LongArrayConfigs = [new LongArrayConfig(["config", "lineGroupDefault", "tagStyleChain"], x => x.ToString())]
        };

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert - 链路径是 "config/lineGroupDefault/tagStyleChain"：res:2 移除、res:3 新增
        var chainDiff = result["config/lineGroupDefault/tagStyleChain"] as JsonObject;
        Assert.NotNull(chainDiff);
        var removed = Assert.Single(chainDiff["remove"] as JsonArray ?? []);
        Assert.Equal("res:2", removed?.GetValue<string>());
        var added = Assert.Single(chainDiff["add"] as JsonArray ?? []);
        Assert.Equal("res:3", added?.GetValue<string>());
        Assert.Null(chainDiff["replace"]);
    }

    [Fact]
    public void Diff_Object_KeyedLineTagStyleChain_RecordsChanges()
    {
        // Line/LineGroup.tagStyleChain（2026-11-29 标签样式级联，save.ts）：键控数组
        // （lines/lineGroups 的 KeyedArrayConfig）元素内部的字符串数组——走 keyed obj
        // replace 整体比对，无需 LongArrayConfig 注册
        // Arrange
        var oldJson = @"{
            ""lines"": [
                { ""id"": 11, ""pts"": [1, 2], ""name"": ""1号线"", ""nameSub"": """", ""type"": 0, ""color"": ""#fff"", ""tagStyleChain"": [""res:1""] }
            ]
        }";
        var newJson = @"{
            ""lines"": [
                { ""id"": 11, ""pts"": [1, 2], ""name"": ""1号线"", ""nameSub"": """", ""type"": 0, ""color"": ""#fff"", ""tagStyleChain"": [""res:1"", ""res:2""] }
            ]
        }";
        var options = new DiffOptions
        {
            KeyedArrayConfigs = [new KeyedArrayConfig(["lines"], true)]
        };

        // Act
        var result = DiffGenerator.Diff(oldJson, newJson, options);

        // Assert - 键控 replace：line 11 的 tagStyleChain 整条进 old/new
        var linesReplace = (result["lines"] as JsonObject)?["replace"] as JsonArray;
        Assert.NotNull(linesReplace);
        var line11 = Assert.Single(linesReplace);
        Assert.Single(line11?["old"]?["tagStyleChain"] as JsonArray ?? []);
        Assert.Equal(2, (line11?["new"]?["tagStyleChain"] as JsonArray)?.Count);
    }
}
