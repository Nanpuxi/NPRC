// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { Save, Line, TimeSlice, ControlPoint } from 'aarc-core/models/save'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { nextTick } from 'vue'

function createSave(lines: Line[], timeSlices: TimeSlice[] = []): Save {
    return {
        idIncre: 1,
        points: [],
        lines,
        textTags: [],
        cvsSize: [1000, 1000],
        config: {},
        meta: {},
        timeSlices,
    } as Save
}

describe('saveStore linePtsChanged watch', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    it('修改线路 pts 应触发 linePtsChanged 回调', async () => {
        const saveStore = useSaveStore()
        const line: Line = { id: 1, pts: [10, 20, 30], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save = createSave([line])

        // 等待 watch 初次触发，记录快照
        await nextTick()

        const changedLineIds: number[][] = []
        saveStore.linePtsChanged = (ids: number[]) => {
            changedLineIds.push(ids)
        }

        // 修改 pts（需要触发 save 的响应式更新）
        saveStore.save.lines[0].pts.push(40)
        await nextTick()

        expect(changedLineIds).toHaveLength(1)
        expect(changedLineIds[0]).toEqual([1])
    })

    it('未修改 pts 不应触发回调', async () => {
        const saveStore = useSaveStore()
        const line: Line = { id: 1, pts: [10, 20, 30], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save = createSave([line])

        await nextTick()

        const changedLineIds: number[][] = []
        saveStore.linePtsChanged = (ids: number[]) => {
            changedLineIds.push(ids)
        }

        // 不修改任何东西
        await nextTick()

        expect(changedLineIds).toHaveLength(0)
    })

    it('修改线路其他属性（如 name）不应触发回调', async () => {
        const saveStore = useSaveStore()
        const line: Line = { id: 1, pts: [10, 20, 30], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save = createSave([line])

        await nextTick()

        const changedLineIds: number[][] = []
        saveStore.linePtsChanged = (ids: number[]) => {
            changedLineIds.push(ids)
        }

        line.name = '新名称'
        await nextTick()

        expect(changedLineIds).toHaveLength(0)
    })

    it('新增线路不应触发回调', async () => {
        const saveStore = useSaveStore()
        const line1: Line = { id: 1, pts: [10, 20], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save = createSave([line1])

        await nextTick()

        const changedLineIds: number[][] = []
        saveStore.linePtsChanged = (ids: number[]) => {
            changedLineIds.push(ids)
        }

        const line2: Line = { id: 2, pts: [30, 40], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save.lines.push(line2)
        await nextTick()

        expect(changedLineIds).toHaveLength(0)
    })

    it('删除线路不应触发回调', async () => {
        const saveStore = useSaveStore()
        const line1: Line = { id: 1, pts: [10, 20], name: '', nameSub: '', color: '', type: 0 } as Line
        const line2: Line = { id: 2, pts: [30, 40], name: '', nameSub: '', color: '', type: 0 } as Line
        saveStore.save = createSave([line1, line2])

        await nextTick()

        const changedLineIds: number[][] = []
        saveStore.linePtsChanged = (ids: number[]) => {
            changedLineIds.push(ids)
        }

        saveStore.save.lines.splice(1, 1)
        await nextTick()

        expect(changedLineIds).toHaveLength(0)
    })
})

describe('saveStore tryMergePt 选区组转移', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    it('合并重合控制点后，选区组成员 id 应转移到保留点并去重', async () => {
        const saveStore = useSaveStore()
        const line: Line = { id: 1, pts: [10, 20, 30], name: '', nameSub: '', color: '', type: 0 } as Line
        const save = createSave([line])
        save.points = [
            { id: 10, pos: [0, 0] } as ControlPoint,
            { id: 20, pos: [0, 0] } as ControlPoint,
            { id: 30, pos: [100, 100] } as ControlPoint,
        ]
        save.selectionGroups = [{ id: 100, ptIds: [20, 30, 10], tagIds: [] }]
        saveStore.save = save
        await nextTick()

        const res = saveStore.tryMergePt(10)
        expect(res).toBeTruthy()

        const group = saveStore.save!.selectionGroups![0]
        expect(group.ptIds).not.toContain(20)
        expect([...group.ptIds].sort((a, b) => a - b)).toEqual([10, 30])
    })
})

describe('saveStore getLinesDecidedPtNameSSize', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    function createPt(id: number): ControlPoint {
        return { id, pos: [0, 0], dir: 0, sta: 1 } as ControlPoint
    }

    it('线路 ptNameSSize > 0 时优先于线宽映射', () => {
        const saveStore = useSaveStore()
        const configStore = useConfigStore()
        configStore.config.lineWidthMapped = { '2': { staNameSSize: 0.8 } }
        saveStore.save = createSave([
            { id: 1, pts: [10], name: '', nameSub: '', color: '', type: 0, width: 2, ptNameSSize: 0.5 } as Line
        ])
        saveStore.save.points = [createPt(10)]

        expect(saveStore.getLinesDecidedPtNameSSize(10)).toBe(0.5)
    })

    it('线路未设置时回退到 lineWidthMapped[width].staNameSSize', () => {
        const saveStore = useSaveStore()
        const configStore = useConfigStore()
        configStore.config.lineWidthMapped = { '2': { staNameSSize: 0.8 } }
        saveStore.save = createSave([
            { id: 1, pts: [10], name: '', nameSub: '', color: '', type: 0, width: 2 } as Line
        ])
        saveStore.save.points = [createPt(10)]

        expect(saveStore.getLinesDecidedPtNameSSize(10)).toBe(0.8)
    })

    it('各级来源均未设置时返回 0（不做 width/默认值兜底）', () => {
        const saveStore = useSaveStore()
        saveStore.save = createSave([
            { id: 1, pts: [10], name: '', nameSub: '', color: '', type: 0, width: 2, ptNameSize: 3 } as Line
        ])
        saveStore.save.points = [createPt(10)]

        expect(saveStore.getLinesDecidedPtNameSSize(10)).toBe(0)
    })

    it('多条线路取最大值，未设置的线路按 0 参与', () => {
        const saveStore = useSaveStore()
        saveStore.save = createSave([
            { id: 1, pts: [10], name: '', nameSub: '', color: '', type: 0, ptNameSSize: 0.6 } as Line,
            { id: 2, pts: [10], name: '', nameSub: '', color: '', type: 0, width: 5 } as Line
        ])
        saveStore.save.points = [createPt(10)]

        expect(saveStore.getLinesDecidedPtNameSSize(10)).toBe(0.6)
    })

    it('无线路的点返回 0', () => {
        const saveStore = useSaveStore()
        saveStore.save = createSave([])
        saveStore.save.points = [createPt(10)]

        expect(saveStore.getLinesDecidedPtNameSSize(10)).toBe(0)
    })
})

describe('saveStore 转角半径配置自愈', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    function createPt(id: number): ControlPoint {
        return { id, pos: [0, 0], dir: 0, sta: 1 } as ControlPoint
    }

    it('点被移出线路时，移除其对该线路的配置；其他线路的配置保留', () => {
        const saveStore = useSaveStore()
        saveStore.save = createSave([
            { id: 1, pts: [10, 20], name: '', nameSub: '', color: '', type: 0 } as Line,
            { id: 2, pts: [10, 30], name: '', nameSub: '', color: '', type: 0 } as Line,
        ])
        const pt = createPt(10)
        pt.turnRadiusPerLine = { 1: { corner: 50 }, 2: { segHead: 20 } }
        saveStore.save.points = [pt, createPt(20), createPt(30)]

        saveStore.removePtFromLine(10, 1)

        expect(pt.turnRadiusPerLine).toEqual({ 2: { segHead: 20 } })
    })

    it('点被移出线路后该线路配置清空时，整个记录置回 undefined', () => {
        const saveStore = useSaveStore()
        saveStore.save = createSave([
            { id: 1, pts: [10, 20], name: '', nameSub: '', color: '', type: 0 } as Line,
        ])
        const pt = createPt(10)
        pt.turnRadiusPerLine = { 1: { corner: 50 } }
        saveStore.save.points = [pt, createPt(20)]

        saveStore.removePtFromLine(10, 1)

        expect(pt.turnRadiusPerLine).toBeUndefined()
    })
})
