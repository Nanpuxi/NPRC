// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export const SECOND_MS = 1000
export const MINUTE_MS = 60 * SECOND_MS

export const KICK_PROMPT_WAIT_MS = 20 * SECOND_MS
export const KICK_TAKEOVER_WAIT_MS = 20 * SECOND_MS
export const KICK_IDLE_THRESHOLD_MS = 10 * MINUTE_MS
export const KICK_INFO_REFRESH_MS = 30 * SECOND_MS

export const SAVE_REMINDER_INTERVAL_MS = 10 * MINUTE_MS
export const SAVE_REMINDER_EARLY_MS = 1 * MINUTE_MS
export const SAVE_REMINDER_DELAY_MS = SAVE_REMINDER_INTERVAL_MS - SAVE_REMINDER_EARLY_MS

export function secText(ms: number) {
    return `${ms / SECOND_MS}秒`
}

export function minText(ms: number) {
    return `${ms / MINUTE_MS}分钟`
}
