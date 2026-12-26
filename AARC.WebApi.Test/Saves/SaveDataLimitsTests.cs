// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.IO.Compression;
using System.Text;
using AARC.WebApi.Services.Saves;
using AARC.WebApi.Utils.Exceptions;

namespace AARC.WebApi.Test.Saves;

public class SaveDataLimitsTests
{
    private static MemoryStream GzipOf(string content)
    {
        var ms = new MemoryStream();
        using (var gzip = new GZipStream(ms, CompressionMode.Compress, leaveOpen: true))
        {
            var bytes = Encoding.UTF8.GetBytes(content);
            gzip.Write(bytes, 0, bytes.Length);
        }
        ms.Position = 0;
        return ms;
    }

    [Fact]
    public void ReadGzip_SmallContent_RoundTrips()
    {
        var content = """{"points":[{"id":1,"pos":[0,0]}]}""";
        using var ms = GzipOf(content);
        var result = SaveDataLimits.ReadGzipDecompressedWithLimit(ms, 1024);
        Assert.Equal(content, result);
    }

    [Fact]
    public void ReadGzip_ExactLimit_Succeeds()
    {
        var content = new string('a', 100_000);
        using var ms = GzipOf(content);
        var result = SaveDataLimits.ReadGzipDecompressedWithLimit(ms, 100_000);
        Assert.Equal(content, result);
    }

    [Fact]
    public void ReadGzip_OneCharOverLimit_Throws()
    {
        var content = new string('a', 100_001);
        using var ms = GzipOf(content);
        Assert.Throws<RequestInvalidException>(
            () => SaveDataLimits.ReadGzipDecompressedWithLimit(ms, 100_000));
    }

    [Fact]
    public void ReadGzip_BombRatio_ThrowsBeforeMaterializing()
    {
        // 高重复内容：几十 KB 的 gzip 解出 20M 字符，模拟 gzip 炸弹
        var content = new string('a', 20 * 1024 * 1024);
        using var ms = GzipOf(content);
        Assert.Throws<RequestInvalidException>(
            () => SaveDataLimits.ReadGzipDecompressedWithLimit(ms, SaveDataLimits.MaxSaveJsonChars));
    }

    [Fact]
    public void ReadGzip_InvalidStream_Throws()
    {
        using var ms = new MemoryStream("not a gzip stream"u8.ToArray());
        Assert.ThrowsAny<Exception>(
            () => SaveDataLimits.ReadGzipDecompressedWithLimit(ms, 1024));
    }

    [Fact]
    public void ThrowIfSaveDataTooLarge_UnderLimit_Ok()
    {
        SaveDataLimits.ThrowIfSaveDataTooLarge(new string('a', SaveDataLimits.MaxSaveJsonChars));
    }

    [Fact]
    public void ThrowIfSaveDataTooLarge_OverLimit_Throws()
    {
        Assert.Throws<RequestInvalidException>(
            () => SaveDataLimits.ThrowIfSaveDataTooLarge(new string('a', SaveDataLimits.MaxSaveJsonChars + 1)));
    }
}
