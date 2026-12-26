// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia"
import { ref } from "vue"

const storeId = 'heartbeatStatus'

export const useHeartbeatStatusStore = defineStore(storeId, () => {
    // 上次心跳成功的时间（Unix 时间戳，毫秒）；0 表示尚无成功记录
    const lastSuccessAt = ref(0)

    function markSuccess(time: number = Date.now()) {
        lastSuccessAt.value = time
    }

    /**
     * 距离上次成功心跳过去了多少毫秒；尚无成功记录时返回 0
     */
    function sinceLastSuccessMs(now: number = Date.now()): number {
        if (lastSuccessAt.value <= 0)
            return 0
        return now - lastSuccessAt.value
    }

    return {
        lastSuccessAt,
        markSuccess,
        sinceLastSuccessMs
    }
})
