// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { LineSliceBase } from "aarc-core/models/save"
import type { SliceEndpointIndices } from "aarc-core/models/stores/saveDerived/slice/sliceResolverStore"

/**
 * sliceEditor 表格单元格角色判定（纯函数，自 components/sidebars/options/slices/
 * sliceEditor.ts 上移至 models 侧）。上移原因：customTool 的 staLists 派生切片
 * （docs/diy-custom-tool/README.md §11）须与 sliceEditor UI 显示信息完全一致，
 * 同一口径只允许一份实现。sliceEditor.ts 现仅 re-export 保持既有 import 路径。
 */

export type CellRole = 'start' | 'middle' | 'end' | 'startAndEnd' | 'empty'

export interface CellInfo {
    role: CellRole
    /** 当 role 为 start/end/startAndEnd 时，表示该位置关联的 slice id；
     * startAndEnd 时取 end slice 的 id（靠上的 slice） */
    sliceId?: number
    /** 该单元格是否作为任意 slice 的起点或终点（包括 startAndEnd） */
    isStartOrEnd: boolean
    /** 该单元格是否作为某个 slice 的纯起点或纯终点（排除 startAndEnd） */
    isPureStartOrEnd: boolean
}

/** 判断某行单元格在 slice 列表中的角色
 *
 * 角色语义：
 * - 'start'    : 某 slice 的起点（且不是任何 slice 的终点）
 * - 'end'      : 某 slice 的终点（且不是任何 slice 的起点）
 * - 'startAndEnd': 同时是一个 slice 的终点和另一个 slice 的起点（交界）
 * - 'middle'   : 位于某 slice 内部（非端点）
 * - 'empty'    : 不属于任何 slice
 *
 * sliceId: 当 role 为 start/end/startAndEnd 时有效。
 *   - start/end 时取对应 slice 的 id
 *   - startAndEnd 时取 end slice 的 id（靠上的 slice）
 */
export function getCellInfo(
    slices: LineSliceBase[],
    sliceIndicesMap: Map<number, SliceEndpointIndices | undefined>,
    rowIdx: number
): CellInfo {
    let isStartOfSome = false
    let isEndOfSome = false
    let startSliceId: number | undefined
    let endSliceId: number | undefined
    let middleSliceId: number | undefined

    for (const slice of slices) {
        const resolved = sliceIndicesMap.get(slice.id)
        if (!resolved) continue
        if (rowIdx < resolved.fromIdx || rowIdx > resolved.toIdx) continue

        const isStart = rowIdx === resolved.fromIdx
        const isEnd = rowIdx === resolved.toIdx

        if (isStart) {
            isStartOfSome = true
            startSliceId = slice.id
        }
        if (isEnd) {
            isEndOfSome = true
            endSliceId = slice.id
        }
        if (!isStart && !isEnd) {
            // middle
            middleSliceId = slice.id
        }
    }

    const isStartOrEnd = isStartOfSome || isEndOfSome

    // 优先级：startAndEnd > start > end > middle > empty
    // startAndEnd：同时是某个 slice 的 end 和另一个 slice 的 start
    // 注意：同一 slice 的 from=to（单行 slice）不算 startAndEnd
    if (isEndOfSome && isStartOfSome && endSliceId !== startSliceId) {
        // sliceId 取 end slice 的 id（靠上的 slice）
        return { role: 'startAndEnd', sliceId: endSliceId, isStartOrEnd, isPureStartOrEnd: false }
    }
    if (isStartOfSome) {
        return { role: 'start', sliceId: startSliceId, isStartOrEnd, isPureStartOrEnd: true }
    }
    if (isEndOfSome) {
        return { role: 'end', sliceId: endSliceId, isStartOrEnd, isPureStartOrEnd: true }
    }
    if (middleSliceId !== undefined) {
        return { role: 'middle', sliceId: middleSliceId, isStartOrEnd, isPureStartOrEnd: false }
    }
    return { role: 'empty', isStartOrEnd, isPureStartOrEnd: false }
}

/** 预计算所有行的 CellInfo，返回 Map<rowIdx, CellInfo> */
export function buildCellInfoMap(
    slices: LineSliceBase[],
    sliceIndicesMap: Map<number, SliceEndpointIndices | undefined>,
    rowCount: number
): Map<number, CellInfo> {
    const map = new Map<number, CellInfo>()
    for (let i = 0; i < rowCount; i++) {
        map.set(i, getCellInfo(slices, sliceIndicesMap, i))
    }
    return map
}
