// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Models.Db.Context.Specific
{
    public class AarcSqlserverContext : AarcContext
    {
        private readonly AarcContextOptions _options;
        private const string acceptDbType = "sqlserver";
        public AarcSqlserverContext(AarcContextOptions options)
        {
            if (options.Type?.ToLower() != acceptDbType)
                throw new Exception($"数据库类型配置异常，应为:{acceptDbType}");
            _options = options;
        }
        protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
        {
            var level = _options.CompatibilityLevel;
            if (level is < 60 or > 200)
                throw new Exception($"SQL Server 兼容性等级(配置项Db:CompatibilityLevel)不合法: {level}");
            optionsBuilder.UseSqlServer(_options.ConnStr,
                b =>
                {
                    if (level is int l)
                        b.UseCompatibilityLevel(l);
                });
        }
    }
}
