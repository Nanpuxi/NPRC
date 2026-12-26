// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json;
using AARC.WebApi.Services.Saves;
using Microsoft.Extensions.Logging.Abstractions;

namespace AARC.WebApi.Test.Saves;

public class SaveDiffBuildTests
{
    // BuildDiff 为纯计算，不触碰 DbContext/Mapper，用 NullLogger 即可
    private static SaveDiffService NewService()
        => new(null!, null!, NullLogger<SaveDiffService>.Instance);

    private static JsonDocument Parse(string json) => JsonDocument.Parse(json);

    [Fact]
    public void BuildDiff_KeyedArrayChange_ProducesLzPackagedEntity()
    {
        using var oldDoc = Parse("""{"points":[{"id":1,"pos":[0,0]}]}""");
        using var newDoc = Parse("""{"points":[{"id":1,"pos":[5,6]}]}""");
        var service = NewService();

        var entity = service.BuildDiff(oldDoc, newDoc, saveId: 3, userId: 4);

        Assert.Equal(3, entity.SaveId);
        Assert.Equal(4, entity.UserId);
        Assert.True(entity.Data.Length > 0);
        var diffJson = SaveDataCompression.Decompress(entity.Data);
        Assert.NotNull(diffJson);
        Assert.Equal(entity.Length, diffJson.Length);
        // diff JSON 记录 points 的 replace
        Assert.Contains("points", diffJson);
        Assert.Contains("replace", diffJson);
    }

    [Fact]
    public void BuildDiff_IdenticalDocs_ProducesEmptyDiff()
    {
        using var oldDoc = Parse("""{"points":[{"id":1,"pos":[0,0]}]}""");
        using var newDoc = Parse("""{"points":[{"id":1,"pos":[0,0]}]}""");
        var service = NewService();

        var entity = service.BuildDiff(oldDoc, newDoc, 1, 1);

        Assert.Equal("{}", SaveDataCompression.Decompress(entity.Data));
    }

    [Fact]
    public void BuildDiff_AddRemoveEntries_RecordsBothDirections()
    {
        using var oldDoc = Parse("""{"points":[{"id":1,"pos":[0,0]},{"id":2,"pos":[1,1]}]}""");
        using var newDoc = Parse("""{"points":[{"id":1,"pos":[0,0]},{"id":3,"pos":[2,2]}]}""");
        var service = NewService();

        var entity = service.BuildDiff(oldDoc, newDoc, 1, 1);
        var diffJson = SaveDataCompression.Decompress(entity.Data);

        Assert.NotNull(diffJson);
        Assert.Contains("add", diffJson);
        Assert.Contains("remove", diffJson);
    }
}
