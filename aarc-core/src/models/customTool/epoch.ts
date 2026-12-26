// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 工具数据新鲜度的"渲染代际"（docs/diy-custom-tool/README.md §4.4 epoch 方案）：
 * save 的数据变更以"非 suppress 渲染"（编辑提交/undo/远程 op/saveOps 应用）与
 * 整档替换（装载/快照装填/relaunchDerivedStores）为代际边界递增——录制到达/
 * 视图移动/参数改动等 suppress 渲染不代表数据变化，不得递增（否则工具录制
 * 缓存每帧失效，形成"到达→重绘→失效→重录"的沙箱往返活锁，2026-11-19 修复）。
 * 数据快照按 [needs, epoch] 缓存，避免每帧序列化大存档。
 */

let epoch = 0

export function toolDataEpoch(): number {
    return epoch
}

export function bumpToolDataEpoch(): void {
    epoch++
}
