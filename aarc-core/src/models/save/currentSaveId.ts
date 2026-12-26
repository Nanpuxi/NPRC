// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 当前编辑器存档的 id，由宿主（web 的 Editor.vue）从路由参数设置；
 * core 不直接读取 route。
 */

let currentSaveIdRaw: string | undefined

export function setCurrentSaveIdRaw(id: string) {
    currentSaveIdRaw = id
}

/** 当前存档 id 的原始字符串（demo 模式等非数值场景为原样字符串） */
export function getCurrentSaveIdRaw(): string | undefined {
    return currentSaveIdRaw
}

/** 当前存档的数值 id；非数值（如 demo 模式）或未设置时返回 undefined */
export function getCurrentSaveIdNum(): number | undefined {
    const n = parseInt(currentSaveIdRaw ?? '')
    return isNaN(n) ? undefined : n
}
