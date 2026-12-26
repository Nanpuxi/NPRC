// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.Collab;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace AARC.WebApi.Services.Collab;

public static class CollabServiceCollection
{
    public static IServiceCollection AddCollabServices(this IServiceCollection services, IConfiguration config)
    {
        services.Configure<CollabOptions>(config.GetSection("Collab"));
        services.AddSingleton(sp =>
        {
            var rooms = new CollabRoomManager(
                sp.GetRequiredService<IOptions<CollabOptions>>().Value);
            // 房主断网宽限期超时关房（backend-plan.md §7.1 ③）：管理器零依赖不持有 IHubContext，
            // 由这里装配广播回调（锁外触发；到点时房主连接必已不在组内，组广播即"仍在房成员"）
            rooms.GraceCloseNotifier = saveId =>
                sp.GetRequiredService<IHubContext<CollabHub>>()
                    .Clients.Group(saveId.ToString())
                    .SendAsync("RoomClosed", saveId);
            return rooms;
        });
        return services;
    }
}
