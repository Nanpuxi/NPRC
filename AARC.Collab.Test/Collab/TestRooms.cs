// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.Collab;

namespace AARC.Collab.Test;

/// <summary>
/// 每个测试 new 一个全新 CollabRoomManager 实例获得隔离（不依赖 DI 单例）
/// </summary>
internal static class TestRooms
{
    public static CollabRoomManager NewManager(Action<CollabOptions>? configure = null)
    {
        var options = new CollabOptions();
        configure?.Invoke(options);
        return new CollabRoomManager(options);
    }

    /// <summary>
    /// 加入房间。saveOwnerUserId 省略时以 userId 自身为存档所有者——既有用例都是
    /// 首个进房者当房主；"非所有者不能开房"的用例显式传 saveOwnerUserId（见 CollabRoomManagerOwnerTests）
    /// </summary>
    public static JoinCollabRoomResult Join(CollabRoomManager mgr, int saveId, int userId, string? connectionId = null, int? saveOwnerUserId = null)
        => mgr.JoinRoom(saveId, userId, $"user{userId}", connectionId ?? $"conn-{userId}", saveOwnerUserId ?? userId, out _);
}
