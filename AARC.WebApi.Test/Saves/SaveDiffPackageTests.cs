// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Saves;
using AARC.WebApi.Services.Saves;

namespace AARC.WebApi.Test.Saves;

public class SaveDiffPackageTests
{
    [Fact]
    public void Package_SmallDiff_CompressesToGzipAndRoundTrips()
    {
        var diffJson = """{"points":{"add":[{"id":1,"pos":[3,4]}]}}""";
        var entity = SaveDiffService.Package(diffJson, saveId: 7, userId: 8, maxChars: 1024);

        Assert.Equal(diffJson.Length, entity.Length);
        Assert.Equal(7, entity.SaveId);
        Assert.Equal(8, entity.UserId);
        Assert.True(entity.Data.Length > 0);
        // 新数据一律 gzip（magic 1F 8B），存量 LZ 由前端按头字节嗅探
        Assert.Equal(0x1F, entity.Data[0]);
        Assert.Equal(0x8B, entity.Data[1]);
        Assert.Equal(diffJson, SaveDataCompression.Decompress(entity.Data));
    }

    [Fact]
    public void Package_ExactLimit_Compresses()
    {
        // 恰达上限的 JSON 形态 diff（生产 diff 根恒为 '{'）
        var diffJson = "{\"pad\":\"" + new string('x', 990) + "\"}";
        Assert.Equal(1000, diffJson.Length);
        var entity = SaveDiffService.Package(diffJson, saveId: 1, userId: 1, maxChars: 1000);
        Assert.True(entity.Data.Length > 0);
        Assert.Equal(diffJson, SaveDataCompression.Decompress(entity.Data));
    }

    [Fact]
    public void Package_OneCharOverLimit_Truncates()
    {
        var diffJson = new string('x', 1001);
        var entity = SaveDiffService.Package(diffJson, saveId: 1, userId: 1, maxChars: 1000);

        // 截断：Data 置空、Length 保留原始长度
        Assert.Empty(entity.Data);
        Assert.Equal(1001, entity.Length);
    }

    [Fact]
    public void Package_OverProductionLimit_TruncatesWithoutCompressing()
    {
        // 超过生产常量 MaxDiffJsonChars：走截断路径
        var diffJson = new string('x', SaveDataLimits.MaxDiffJsonChars + 1);
        var entity = SaveDiffService.Package(diffJson, saveId: 1, userId: 1, SaveDataLimits.MaxDiffJsonChars);

        Assert.Empty(entity.Data);
        Assert.Equal(diffJson.Length, entity.Length);
    }
}
