// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Security.Cryptography;
using System.Text;

namespace AARC.WebApi.Utils
{
    public static class MD5Helper
    {
        public static string GetMD5(this string input)
        {
            input ??= "";
            byte[] data = MD5.HashData(Encoding.UTF8.GetBytes(input));
            return Convert.ToHexStringLower(data);
        }
        public static string GetMD5(this Stream s)
        {
            using var md5 = MD5.Create();
            byte[] buffer = new byte[8192];
            int bytesRead;
            while ((bytesRead = s.Read(buffer, 0, buffer.Length)) > 0)
            {
                md5.TransformBlock(buffer, 0, bytesRead, null, 0);
            }
            md5.TransformFinalBlock(buffer, 0, 0);
            return Convert.ToHexStringLower(md5.Hash ?? [0x0]);
        }
    }
}

