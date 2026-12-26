// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.IO.Compression;
using System.Text;

namespace AARC.WebApi.Services.Saves;

/// <summary>
/// 存档数据大小限制：防止超大输入引发 CPU/内存爆炸（gzip 炸弹、LZString 超线性压缩）。
/// 背景与完整方案见 docs/save-compression-migration.md
/// </summary>
public static class SaveDataLimits
{
    /// 存档 JSON 解压后字符数上限（UpdateData 与 UpdateDataCompressed 两条路径共用）。
    /// 实地检查：>2M 字符的存档在前端几乎无法打开/编辑（疑为脚本写入），冻结可接受
    public const int MaxSaveJsonChars = 3 * 1024 * 1024;
    /// 压缩上传（gzip）的 multipart 请求体字节数上限
    public const int MaxCompressedUploadBytes = 16 * 1024 * 1024;
    /// diff JSON 字符数上限：超过则只记录长度、不存数据（防止超大 diff 进入超线性的 LZString 压缩）
    public const int MaxDiffJsonChars = 4 * 1024 * 1024;

    /// <summary>
    /// 校验解压后的存档 JSON 字符数，超限抛 RqEx
    /// </summary>
    public static void ThrowIfSaveDataTooLarge(string data)
    {
        if (data.Length > MaxSaveJsonChars)
            throw new RqEx($"存档数据过大（{data.Length}字符），上限{MaxSaveJsonChars}字符");
    }

    /// <summary>
    /// 从 gzip 流解压全部文本，解压结果超过 maxChars 字符时立即抛 RqEx
    /// （边读边计数，不先物化无上限的完整字符串，防御 gzip 炸弹）
    /// </summary>
    public static string ReadGzipDecompressedWithLimit(Stream stream, int maxChars)
    {
        using var gzip = new GZipStream(stream, CompressionMode.Decompress);
        using var reader = new StreamReader(gzip);
        var sb = new StringBuilder();
        var buffer = new char[16384];
        var total = 0;
        while (true)
        {
            var read = reader.Read(buffer, 0, buffer.Length);
            if (read <= 0)
                break;
            total += read;
            if (total > maxChars)
                throw new RqEx($"存档数据解压后超过大小上限（{maxChars}字符）");
            sb.Append(buffer, 0, read);
        }
        return sb.ToString();
    }
}
