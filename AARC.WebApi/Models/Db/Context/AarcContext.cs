// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Files;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Models.DbModels.Saves;
using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Models.Db.Context
{
    public abstract class AarcContext: DbContext
    {
        public DbSet<User> Users { get; set; }
        public DbSet<UserHistory> UserHistories { get; set; }
        public DbSet<AuthGrant> AuthGrants { get; set; }
        
        public DbSet<UserFile> UserFiles { get; set; }
        public DbSet<UserFavorite> UserFavorites { get; set; }
        
        public DbSet<Save> Saves { get; set; }
        public DbSet<SaveFolder> SaveFolders { get; set; }
        public DbSet<SaveFolderRelation> SaveFolderRelations { get; set; }
        public DbSet<SaveDiff> SaveDiffs { get; set; }
        public DbSet<SaveComment> SaveComments { get; set; }
    }
}
