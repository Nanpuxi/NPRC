// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { createEmptySave, createLine } from '../../helpers/saveFactory'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore'
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore'
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig'
import { ControlPoint, ControlPointSta, SelectionGroup, TextTag } from 'aarc-core/models/save'
import { collabLockKeyOf, useCollabLockStore } from 'aarc-core/models/stores/collabLockStore'

function pt(id: number): ControlPoint {
    return { id, pos: [id * 10, id * 10], dir: 0, sta: ControlPointSta.sta } as ControlPoint
}

// selectionStore 初始化时会 document.addEventListener，node 环境下需要最小桩
beforeAll(() => {
    if(!(globalThis as Record<string, any>).document)
        (globalThis as Record<string, any>).document = {
            addEventListener: () => {},
            removeEventListener: () => {},
        }
})

describe('selectionStore matchedSelectionGroup', () => {
    beforeEach(() => {
        createTestPinia()
    })

    it('组内含死 id 与重复 id（脏数据）时，点击成员整组选中后仍能匹配到该组', async () => {
        const saveStore = useSaveStore()
        const group: SelectionGroup = { id: 100, ptIds: [10, 99, 20, 10], tagIds: [] }
        saveStore.save = createEmptySave({
            points: [pt(10), pt(20), pt(30)],
            selectionGroups: [group],
        })
        const selectionStore = useSelectionStore()

        selectionStore.applyGroups([group])
        // 死 id 99 被跳过，重复 id 10 在 selected 中天然去重
        expect([...selectionStore.selected].map(s => s.id).sort((a, b) => a - b)).toEqual([10, 20])
        expect(selectionStore.matchedSelectionGroup?.id).toBe(100)
    })

    it('selected 中存在组外元素时不应匹配', () => {
        const saveStore = useSaveStore()
        const group: SelectionGroup = { id: 100, ptIds: [10, 20], tagIds: [] }
        saveStore.save = createEmptySave({
            points: [pt(10), pt(20), pt(30)],
            selectionGroups: [group],
        })
        const selectionStore = useSelectionStore()

        selectionStore.applyGroups([group])
        const pt30 = saveStore.getPtById(30)!
        selectionStore.selected.add(pt30)
        expect(selectionStore.matchedSelectionGroup).toBeUndefined()
    })

    it('未选中任何元素时不应匹配', () => {
        const saveStore = useSaveStore()
        const group: SelectionGroup = { id: 100, ptIds: [10], tagIds: [] }
        saveStore.save = createEmptySave({
            points: [pt(10)],
            selectionGroups: [group],
        })
        const selectionStore = useSelectionStore()

        expect(selectionStore.matchedSelectionGroup).toBeUndefined()
        selectionStore.applyGroups([group])
        expect(selectionStore.matchedSelectionGroup?.id).toBe(100)
        selectionStore.clear()
        expect(selectionStore.matchedSelectionGroup).toBeUndefined()
    })

    it('组内含死 tag id 时应与解析后的存活成员匹配', () => {
        const saveStore = useSaveStore()
        const group: SelectionGroup = { id: 100, ptIds: [10], tagIds: [555] }
        saveStore.save = createEmptySave({
            points: [pt(10)],
            selectionGroups: [group],
        })
        const selectionStore = useSelectionStore()

        selectionStore.applyGroups([group])
        expect(selectionStore.matchedSelectionGroup?.id).toBe(100)
    })
})

describe('selectionStore brush 线路锁定状态处理', () => {
    beforeEach(() => {
        createTestPinia()
        // brush 半径依赖视口尺寸，node 环境下用假 DOM 提供
        useCvsFrameStore().initDoms(
            { clientWidth: 1000, clientHeight: 1000 } as unknown as HTMLDivElement,
            { clientWidth: 1000, clientHeight: 1000 } as unknown as HTMLDivElement,
        )
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [pt(1), pt(2), pt(3), pt(4)],
            lines: [
                createLine([2, 4], { locked: true }),
                createLine([3, 4]),
            ],
        })
    })

    function brushAddAt(c: [number, number]){
        const selectionStore = useSelectionStore()
        selectionStore.mode = 'add'
        selectionStore.setBrushStatus('down')
        selectionStore.brush(c)
    }

    function selectedIds(){
        return [...useSelectionStore().selected].map(s => s.id).sort((a, b) => a - b)
    }

    it('默认“不添加到选区”：锁定线路上的点不被加选，部分锁定的点仍会被加选', () => {
        brushAddAt([25, 25])
        // pt2 仅在锁定线路上（跳过），pt4 所属线路部分锁定（不跳过）
        expect(selectedIds()).toEqual([1, 3, 4])
    })

    it('“可添加到选区”：锁定线路上的点也可被加选', () => {
        useEditorLocalConfigStore().selectionLockedBehavior = 'include'
        brushAddAt([25, 25])
        expect(selectedIds()).toEqual([1, 2, 3, 4])
    })

    it('减选不受锁定过滤影响：锁定点可被刷出选区', () => {
        const saveStore = useSaveStore()
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(saveStore.getPtById(2)!)
        selectionStore.mode = 'sub'
        selectionStore.setBrushStatus('down')
        selectionStore.brush([25, 25])
        expect(selectedIds()).toEqual([])
    })
})

describe('selectionStore 本地删除后清理选区', () => {
    beforeEach(() => {
        createTestPinia()
    })

    it('删除被选中的点：从选区移除并释放其协作锁，死 id 不再计入 selectedIdSets', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({ points: [pt(10), pt(20)] })
        const selectionStore = useSelectionStore()
        const lockStore = useCollabLockStore()
        const pt10 = saveStore.getPtById(10)!
        selectionStore.selected.add(pt10)
        selectionStore.selected.add(saveStore.getPtById(20)!)
        lockStore.acquireMine(collabLockKeyOf(pt10), pt10)

        saveStore.removePt(10)

        expect([...selectionStore.selected].map(s => s.id)).toEqual([20])
        expect([...selectionStore.selectedIdSets().ptIds]).toEqual([20])
        expect(lockStore.myLocks.has(collabLockKeyOf(pt10))).toBe(false)
    })

    it('删除被选中的文本标签：从选区移除', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            textTags: [{ id: 5, pos: [0, 0] } as TextTag],
        })
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(saveStore.getTextTagById(5)!)
        selectionStore.selected.add(pt(10)) // 不在存档里的同名 id 点不应被误删

        saveStore.removeTextTag(5)

        expect([...selectionStore.selected].map(s => s.id)).toEqual([10])
    })

    it('删除钩子多订阅：选区清理不挤掉其他订阅方', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({ points: [pt(10)] })
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(saveStore.getPtById(10)!)
        const fired: number[] = []
        saveStore.onDeletedPoint(id => fired.push(id))

        saveStore.removePt(10)

        expect(fired).toEqual([10])
        expect(selectionStore.selected.size).toBe(0)
    })
})

describe('selectionStore 仅留此项/恢复整组', () => {
    beforeEach(() => {
        createTestPinia()
    })

    function setupSelected(){
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [pt(10), pt(20), pt(30)],
            textTags: [{ id: 5, pos: [0, 0] } as TextTag],
        })
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(saveStore.getPtById(10)!)
        selectionStore.selected.add(saveStore.getPtById(20)!)
        selectionStore.selected.add(saveStore.getPtById(30)!)
        selectionStore.selected.add(saveStore.getTextTagById(5)!)
        return { saveStore, selectionStore }
    }
    function selectedIds(){
        return [...useSelectionStore().selected].map(s => s.id).sort((a, b) => a - b)
    }

    it('缩选只保留指定元素并释放其余锁，恢复后整组回来', () => {
        const { saveStore, selectionStore } = setupSelected()
        const lockStore = useCollabLockStore()
        const pt10 = saveStore.getPtById(10)!
        const pt20 = saveStore.getPtById(20)!
        lockStore.acquireMine(collabLockKeyOf(pt20), pt20)

        selectionStore.narrowToOnly(pt10)
        expect(selectedIds()).toEqual([10])
        expect(selectionStore.narrowedFrom?.ptIds.sort((a, b) => a - b)).toEqual([10, 20, 30])
        expect(selectionStore.narrowedFrom?.tagIds).toEqual([5])
        expect(lockStore.myLocks.has(collabLockKeyOf(pt20))).toBe(false)

        selectionStore.restoreNarrowed()
        expect(selectedIds()).toEqual([5, 10, 20, 30])
        expect(selectionStore.narrowedFrom).toBeUndefined()
        expect(lockStore.myLocks.has(collabLockKeyOf(pt20))).toBe(true)
    })

    it('目标不在选区或选区不足 2 个元素时缩选不生效', () => {
        const { saveStore, selectionStore } = setupSelected()
        const outsider = pt(99)
        selectionStore.narrowToOnly(outsider)
        expect(selectedIds()).toEqual([5, 10, 20, 30])
        expect(selectionStore.narrowedFrom).toBeUndefined()

        selectionStore.selected.clear()
        selectionStore.selected.add(saveStore.getPtById(10)!)
        selectionStore.narrowToOnly(saveStore.getPtById(10)!)
        expect(selectionStore.narrowedFrom).toBeUndefined()
    })

    it('缩选期间被删除的元素在恢复时自动跳过', () => {
        const { saveStore, selectionStore } = setupSelected()
        selectionStore.narrowToOnly(saveStore.getPtById(10)!)
        saveStore.removePt(20)

        selectionStore.restoreNarrowed()
        expect(selectedIds()).toEqual([5, 10, 30])
    })

    it('清空选区时丢弃缩选快照', () => {
        const { saveStore, selectionStore } = setupSelected()
        selectionStore.narrowToOnly(saveStore.getPtById(10)!)
        selectionStore.clear()
        expect(selectionStore.narrowedFrom).toBeUndefined()
        expect(selectionStore.selected.size).toBe(0)
    })
})
