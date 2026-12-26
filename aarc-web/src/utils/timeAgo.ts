// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { onMounted, onUnmounted, ref } from 'vue'

/**
 * 每秒刷新的当前时间戳（用于相对时间显示），组件卸载时自动停止
 */
export function useNowTicker(intervalMs = 1000) {
    const now = ref(Date.now())
    let timer: ReturnType<typeof setInterval> | null = null
    onMounted(() => {
        timer = setInterval(() => {
            now.value = Date.now()
        }, intervalMs)
    })
    onUnmounted(() => {
        if (timer) {
            clearInterval(timer)
            timer = null
        }
    })
    return now
}

/**
 * 相对时间文案（阈值与首页"最新存档"一致）：
 * 4 天及以上不显示（返回空串），其余为 x天前 / x小时前 / x分钟前 / x秒前
 */
export function timeAgoText(nowMs: number, targetMs?: number): string {
    if (!targetMs)
        return ''
    const diff = nowMs - targetMs
    const oneDayMs = 24 * 60 * 60 * 1000
    const oneHourMs = 60 * 60 * 1000
    const oneMinMs = 60 * 1000
    const oneSec = 1000
    if (diff >= oneDayMs * 4)
        return ''
    if (diff > oneDayMs)
        return Math.floor(diff / oneDayMs) + '天前'
    if (diff > oneHourMs)
        return Math.floor(diff / oneHourMs) + '小时前'
    if (diff > oneMinMs)
        return Math.floor(diff / oneMinMs) + '分钟前'
    return Math.floor(diff / oneSec) + '秒前'
}

/**
 * 服务端格式化时间串（如 UserFileDto.lastActive 的 "yyyy-MM-dd HH:mm"）按本地时间解析
 */
export function parseServerTimeString(s?: string | null): number | undefined {
    if (!s)
        return undefined
    const t = new Date(s.replace(' ', 'T')).getTime()
    return isNaN(t) ? undefined : t
}
