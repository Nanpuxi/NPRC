// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.IO.Compression;
using System.Text;
using LZStringCSharp;

namespace AARC.WebApi.Services.Saves;

/// <summary>
/// Save 数据压缩/解压工具类。<br/>
/// 迁移方案见 docs/save-compression-migration.md：
/// <b>写入只写 gzip</b>（LZStringCSharp 压缩为超线性复杂度，是 CPU 高峰根因），
/// <b>读取嗅探双格式</b>（存量 LZ 数据无自描述头，靠 gzip magic 1F 8B 区分），
/// 懒迁移——存档下次被保存时自然重写为 gzip。
/// </summary>
public static class SaveDataCompression
{
    private const byte GzipMagic0 = 0x1F;
    private const byte GzipMagic1 = 0x8B;

    /// <summary>
    /// 将 JSON 字符串压缩为 byte[]（gzip 格式）
    /// </summary>
    public static byte[] Compress(string jsonData)
    {
        if (string.IsNullOrEmpty(jsonData))
            return [];
        using var ms = new MemoryStream();
        using (var gzip = new GZipStream(ms, CompressionMode.Compress, leaveOpen: true))
        {
            var bytes = Encoding.UTF8.GetBytes(jsonData);
            gzip.Write(bytes, 0, bytes.Length);
        }
        return ms.ToArray();
    }

    /// <summary>
    /// 解压为 JSON 字符串：按 gzip magic 嗅探格式解码。<br/>
    /// 域内无歧义证明：LZ 输出的首字节由首字符的低位编码决定，存档 JSON 根恒为 '{'，
    /// LZ 首字节恒为 0x37，不可能等于 gzip magic 0x1F——嗅探对本数据域是安全的。
    /// 解码结果必须像 JSON 根对象（'{' 开头），否则视为失败（LZ 无校验和，
    /// 损坏数据会静默解出垃圾字符串，靠此过滤）。
    /// 失败或输入为空时返回 null（调用方回退到旧字段 Data）。
    /// </summary>
    public static string? Decompress(byte[]? compressedData)
    {
        if (compressedData is null || compressedData.Length == 0)
            return null;
        var isGzip = compressedData.Length >= 2
            && compressedData[0] == GzipMagic0
            && compressedData[1] == GzipMagic1;
        return isGzip
            ? TryGzipDecompress(compressedData)
            : TryLzDecompress(compressedData);
    }

    /// <summary>
    /// 与 <see cref="Decompress"/> 相同（现已全程不抛异常）；保留以兼容既有调用
    /// </summary>
    public static string? TryDecompress(byte[]? compressedData)
        => Decompress(compressedData);

    /// 解码结果必须像存档 JSON（根对象 '{' 开头），否则视为失败返回 null
    private static string? ValidJsonOrNull(string? result)
        => result is not null && result.TrimStart().StartsWith('{') ? result : null;

    private static string? TryGzipDecompress(byte[] data)
    {
        try
        {
            using var ms = new MemoryStream(data);
            using var gzip = new GZipStream(ms, CompressionMode.Decompress);
            using var reader = new StreamReader(gzip);
            return ValidJsonOrNull(reader.ReadToEnd());
        }
        catch
        {
            return null;
        }
    }

    private static string? TryLzDecompress(byte[] data)
    {
        try
        {
            return ValidJsonOrNull(LZString.DecompressFromUint8Array(data));
        }
        catch
        {
            return null;
        }
    }
}
