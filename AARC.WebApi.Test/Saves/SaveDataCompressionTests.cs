// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Services.Saves;
using LZStringCSharp;

namespace AARC.WebApi.Test.Saves;

public class SaveDataCompressionTests
{
    private const string SampleJson = """{"points":[{"id":1,"pos":[3,4],"name":"车站1"}],"lines":[]}""";

    [Fact]
    public void Compress_WritesGzipMagic_AndRoundTrips()
    {
        var compressed = SaveDataCompression.Compress(SampleJson);
        Assert.True(compressed.Length >= 2);
        Assert.Equal(0x1F, compressed[0]);
        Assert.Equal(0x8B, compressed[1]);
        Assert.Equal(SampleJson, SaveDataCompression.Decompress(compressed));
    }

    [Fact]
    public void Decompress_LegacyLzData_SniffsLzAndDecodes()
    {
        var lzBytes = LZString.CompressToUint8Array(SampleJson);
        Assert.Equal(SampleJson, SaveDataCompression.Decompress(lzBytes));
    }

    [Fact]
    public void LzData_OfJsonRoot_NeverMatchesGzipMagic()
    {
        // 域内无歧义证明：LZ 输出首字节由首字符低位编码决定，JSON 根 '{' → 0x37，
        // 数学上不可能等于 gzip magic 0x1F——嗅探对存档数据域是安全的
        var lzBytes = LZString.CompressToUint8Array(SampleJson);
        Assert.Equal(0x37, lzBytes[0]);
        Assert.False(lzBytes[0] == 0x1F && lzBytes[1] == 0x8B);
    }

    [Fact]
    public void Decompress_GarbageBytes_ReturnsNull()
    {
        // LZ 无校验和，垃圾字节会被静默解出垃圾字符串（如 "\0"），
        // 靠 '{' 根校验过滤为 null
        var garbage = new byte[] { 0x00, 0x11, 0x22, 0x33, 0x44 };
        Assert.Null(SaveDataCompression.Decompress(garbage));
    }

    [Fact]
    public void Decompress_LzOfNonJsonContent_FilteredOut()
    {
        // LZ 数据合法但内容不是 JSON 根对象 → 视为无效
        var lzBytes = LZString.CompressToUint8Array("not-json-content");
        Assert.Null(SaveDataCompression.Decompress(lzBytes));
    }

    [Fact]
    public void Decompress_NullOrEmpty_ReturnsNull()
    {
        Assert.Null(SaveDataCompression.Decompress(null));
        Assert.Null(SaveDataCompression.Decompress([]));
    }

    [Fact]
    public void Decompress_CorruptGzipMagicData_ReturnsNull()
    {
        // magic 命中但 gzip 内容损坏（gzip 有 CRC 校验，可靠抛错）→ null，不抛异常
        var corrupt = new byte[] { 0x1F, 0x8B, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 };
        Assert.Null(SaveDataCompression.Decompress(corrupt));
    }

    [Fact]
    public void TryDecompress_KeepsCompatibility()
    {
        var compressed = SaveDataCompression.Compress(SampleJson);
        Assert.Equal(SampleJson, SaveDataCompression.TryDecompress(compressed));
        Assert.Null(SaveDataCompression.TryDecompress(null));
    }
}
