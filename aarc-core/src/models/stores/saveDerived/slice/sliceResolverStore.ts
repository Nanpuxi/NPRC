// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore, storeToRefs } from "pinia";
import { computed } from "vue";
import { useSaveStore } from "../../saveStore";
import { resolveSliceEndpoints } from "./sliceResolver";
import { Line } from "../../../save";
import { removeInvalidSlices } from "aarc-core/models/save/valid/slices";

export interface SliceEndpointIndices {
    fromIdx: number
    toIdx: number
}

export const useSliceResolverStore = defineStore('sliceResolver', () => {
    const saveStore = useSaveStore()
    const { save } = storeToRefs(saveStore)

    // 注册线路点序列变化回调：清除异常 slice
    saveStore.linePtsChanged = (lineIds: number[]) => {
        if (!save.value) return
        removeInvalidSlices(save.value, lineIds)
    }

    const lineMap = computed<Map<number, Line>>(() => {
        const map = new Map<number, Line>()
        for (const line of save.value?.lines || []) {
            map.set(line.id, line)
        }
        return map
    })

    /**
     * 缓存所有 StyleSlice 的解析结果
     * Map<sliceId, {fromIdx, toIdx}>
     */
    const styleSliceIndices = computed<Map<number, SliceEndpointIndices | undefined>>(() => {
        const map = new Map<number, SliceEndpointIndices | undefined>()
        const slices = save.value?.styleSlices
        if (!slices) return map

        for (const slice of slices) {
            const line = lineMap.value.get(slice.line)
            if (!line) {
                map.set(slice.id, undefined)
                continue
            }
            const resolved = resolveSliceEndpoints(line, slice.fromPt, slice.toPt)
            map.set(slice.id, resolved)
        }
        return map
    })

    /**
     * 缓存所有 TimeSlice 的解析结果
     * Map<sliceId, {fromIdx, toIdx}>
     */
    const timeSliceIndices = computed<Map<number, SliceEndpointIndices | undefined>>(() => {
        const map = new Map<number, SliceEndpointIndices | undefined>()
        const slices = save.value?.timeSlices
        if (!slices) return map

        for (const slice of slices) {
            const line = lineMap.value.get(slice.line)
            if (!line) {
                map.set(slice.id, undefined)
                continue
            }
            const resolved = resolveSliceEndpoints(line, slice.fromPt, slice.toPt)
            map.set(slice.id, resolved)
        }
        return map
    })

    return {
        styleSliceIndices,
        timeSliceIndices
    }
})
