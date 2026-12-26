// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { getToolData } from 'aarc-core/models/customTool/collect'
import { collectLineStaListStations } from 'aarc-core/models/stores/saveDerived/slice/staList'
import { buildCellInfoMap, type CellInfo } from 'aarc-core/models/stores/saveDerived/slice/sliceCellInfo'
import { useSliceResolverStore } from 'aarc-core/models/stores/saveDerived/slice/sliceResolverStore'
import { bumpToolDataEpoch } from 'aarc-core/models/customTool/epoch'
import { StaListsSliceEntry } from 'aarc-core/models/customTool/types'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../helpers/piniaTestHelper'
import {
    resetIdCounter, createEmptySave, createPoint, createLine, createTimeSlice, createStyleSlice
} from '../helpers/saveFactory'

function setupSave() {
    const saveStore = useSaveStore()
    //点位拉开距离，避免邻接成簇后无名点经 BFS 借名（借名是真实 UI 行为，见 resolveStaNamePure）
    const pts = [createPoint(1, '甲'), createPoint(2, '乙'), createPoint(3),
        createPoint(4, '丁'), createPoint(5, '戊')]
    pts.forEach((p, i) => { p.pos = [i * 10000, 0] })
    const line = createLine([1, 2, 3, 4, 5])
    const timeSlice = createTimeSlice({ line: line.id, fromPt: 1, toPt: 3, time: {} })
    const styleSlice = createStyleSlice({ line: line.id, fromPt: 4, toPt: 5, style: 2 })
    saveStore.save = createEmptySave({
        points: pts,
        lines: [line],
        timeSlices: [timeSlice],
        styleSlices: [styleSlice]
    })
    return { line, timeSlice, styleSlice }
}

describe('staLists 派生切片（§11：与 sliceEditor UI 同源）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        bumpToolDataEpoch()
    })

    it('站点行/角色行/片段过滤与共享实现完全一致', () => {
        const { line, timeSlice, styleSlice } = setupSave()
        const data = getToolData(['staLists'])
        const staLists = data.staLists as StaListsSliceEntry[]
        expect(staLists.length).toBe(1)
        const entry = staLists[0]
        expect(entry.lineId).toBe(line.id)
        //站点行与 UI 共用函数逐字段一致
        expect(entry.stations).toEqual(collectLineStaListStations(line))
        expect(entry.stations.length).toBe(5)
        //无名点 fallback 口径
        expect(entry.stations[2].isFallbackName).toBe(true)
        expect(entry.stations[2].namePtId).toBe(3)
        expect(entry.stations[0].isFallbackName).toBe(false)
        //片段按线过滤
        expect(entry.timeSlices).toEqual([JSON.parse(JSON.stringify(timeSlice))])
        expect(entry.styleSlices).toEqual([JSON.parse(JSON.stringify(styleSlice))])
        //角色行与 sliceEditor 的 buildCellInfoMap 同源判定一致
        const resolver = useSliceResolverStore()
        const timeRows = buildCellInfoMap([timeSlice], resolver.timeSliceIndices, 5)
        const styleRows = buildCellInfoMap([styleSlice], resolver.styleSliceIndices, 5)
        for (let i = 0; i < 5; i++) {
            expect(entry.rows[i].time).toEqual(timeRows.get(i))
            expect(entry.rows[i].style).toEqual(styleRows.get(i))
        }
        //time 片段覆盖行 0-2：start/middle/end；style 片段覆盖行 3-4
        expect(entry.rows.map(r => r.time.role)).toEqual(['start', 'middle', 'end', 'empty', 'empty'])
        expect(entry.rows.map(r => r.style.role)).toEqual(['empty', 'empty', 'empty', 'start', 'end'])
        expect(entry.rows[0].time.sliceId).toBe(timeSlice.id)
        expect(entry.rows[4].style.sliceId).toBe(styleSlice.id)
        expect((entry.rows[1].time as CellInfo).isStartOrEnd).toBe(false)
        expect((entry.rows[0].time as CellInfo).isPureStartOrEnd).toBe(true)
    })

    it('纯数据可结构化克隆（无 Proxy/函数，JSON 往返无损）', () => {
        setupSave()
        const data = getToolData(['staLists'])
        const roundtripped = JSON.parse(JSON.stringify(data.staLists)) as StaListsSliceEntry[]
        expect(roundtripped).toEqual(data.staLists)
    })

    it('存档变更经 epoch 失效后重新收集（改站名反映到新快照）', () => {
        setupSave()
        const before = (getToolData(['staLists']).staLists as StaListsSliceEntry[])[0]
        expect(before.stations[0].name).toBe('甲')
        //同 epoch 命中缓存
        const cached = (getToolData(['staLists']).staLists as StaListsSliceEntry[])[0]
        expect(cached).toBe(before)
        //改名 + 渲染提交（epoch bump）→ 新快照
        useSaveStore().save!.points[0].name = '甲改'
        bumpToolDataEpoch()
        const after = (getToolData(['staLists']).staLists as StaListsSliceEntry[])[0]
        expect(after.stations[0].name).toBe('甲改')
        expect(after).not.toBe(before)
    })
})
