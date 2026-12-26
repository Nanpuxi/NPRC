// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia"
import { ref } from "vue"

const storeId = 'kickedFromCanvas'
const gcExpireHours = 1

export const useKickedFromCanvasStore = defineStore(storeId, () => {
    // saveId -> 被踢出提示出现的时间（Unix 时间戳，毫秒）
    const records = ref<Record<number, number>>({})

    function markKicked(saveId: number, time: number = Date.now()) {
        records.value[saveId] = time
        gc()
    }

    function getKickedTime(saveId: number): number | undefined {
        gc()
        return records.value[saveId]
    }

    /**
     * 判断当前是否仍处于被踢出的宽限期内。
     * 每次调用都会自动清理所有过期记录，避免数据越堆越多。
     * @param saveId 存档 Id
     * @param waitMs 宽限时长（毫秒）
     */
    function isStillKicked(saveId: number, waitMs: number): boolean {
        const t = records.value[saveId]
        const stillKicked = t !== undefined && Date.now() - t < waitMs
        if (t !== undefined && !stillKicked) {
            delete records.value[saveId]
        }
        gc()
        return stillKicked
    }

    function gc() {
        const now = Date.now()
        const expireMs = gcExpireHours * 60 * 60 * 1000
        for (const id in records.value) {
            const t = records.value[id]
            if (now - t > expireMs) {
                delete records.value[id]
            }
        }
    }

    return {
        records,
        markKicked,
        getKickedTime,
        isStillKicked,
        gc
    }
}, {
    persist: {
        key: `aarc-${storeId}`,
        pick: ['records']
    }
})
