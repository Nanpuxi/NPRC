// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.Db.Context;
using AARC.WebApi.Models.DbModels;
using AARC.WebApi.Models.DbModels.Files;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Models.DbModels.Saves;
using AARC.WebApi.Services.App.HttpAuthInfo;

namespace AARC.WebApi.Services.Identities.AuthGrants;

public class AuthGrantOwnerService(
    AarcContext context,
    HttpUserIdProvider userIdProvider)
{
    public void EnsureIsOwnerOf(AuthGrantOn on, int onId)
    {
        if (onId == 0)
            return;
        int owner = GetOwnerOf(on, [onId]).FirstOrDefault();
        int uid = userIdProvider.RequireUserId();
        if (owner != uid)
            throw new RqEx("非所有者，无权操作");
    }
    
    public List<int> GetOwnerOf(AuthGrantOn on, List<int> onIds)
    {
        if (onIds.Any(x => x == 0))
            throw new InvalidOperationException("onId在此处不能为0");
        switch (on)
        {
            case AuthGrantOn.Save:
                return GetOwnersOf<Save>(onIds);
            case AuthGrantOn.SaveFolder:
                return GetOwnersOf<SaveFolder>(onIds);
            case AuthGrantOn.UserFile:
                return GetOwnersOf<UserFile>(onIds);
            case AuthGrantOn.Unknown:
            default:
                throw new InvalidOperationException("未知的AuthGrantOn类型");
        }
    }
    
    public List<int> GetOwnersOf<T>(List<int> ids) where T : class, IDbModel, IOwnable
    {
        var ownerMap = context.Set<T>()
            .Where(x => ids.Contains(x.Id))
            .ToDictionary(x => x.Id, x => x.OwnerUserId);
        var res = new List<int>();
        foreach (var id in ids)
        {
            ownerMap.TryGetValue(id, out var userId);
            res.Add(userId);
        }
        return res;
    }
}