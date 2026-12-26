// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

namespace AARC.WebApi.Utils
{
    public static class VerificationCode
    {
        /// <summary>
        /// 生成指定长度的验证码：取GUID的无连字符形式（0-9A-F）的前若干位
        /// </summary>
        public static string Generate(int length)
        {
            if (length < 1 || length > 32)
                throw new ArgumentOutOfRangeException(nameof(length), "验证码长度必须在1-32之间");
            return Guid.NewGuid().ToString("N")[..length].ToUpperInvariant();
        }
    }
}
