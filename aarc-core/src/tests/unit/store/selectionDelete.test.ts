// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore'
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig'
import { useSelectionDeletePromptStore } from 'aarc-core/models/stores/selectionDeletePromptStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createPoint, createLine } from '../../helpers/saveFactory'

/**
 * 批量选择“删除行为”分发（envStore.dispatchSelectionDelete，经 delActivePt/delActiveTextTag 触发）：
 * - 未选择(undefined)：挂起删除并弹窗，确认后按所选执行（组件侧回写设置，此处直接模拟）
 * - all：删除整个选区；single：仅删目标元素；不在选区/选区不足 2 个：直接删除
 */

ensureDomStub()

function buildSave() {
    resetIdCounter()
    const p1 = createPoint(1, '甲')
    const p2 = createPoint(2, '乙')
    const p3 = createPoint(3, '丙')
    const t1 = { id: 90, pos: [10, 20] as [number, number], text: '签一' }
    const t2 = { id: 91, pos: [30, 40] as [number, number], text: '签二' }
    const save = createEmptySave({
        meta: { textTagIconsVersion: 1 },
        points: [p1, p2, p3],
        lines: [createLine([1, 2, 3])],
        textTags: [t1, t2]
    })
    return { save, p1, p2, p3, t1, t2 }
}

describe('批量选择删除行为分发', () => {
    function setup() {
        createTestPinia()
        const built = buildSave()
        useSaveStore().save = built.save
        useEditorLocalConfigStore().selectionDeleteBehavior = undefined
        return built
    }

    it('未选择：删除选区内元素时挂起并弹窗，确认“全部删除”后删除整个选区', () => {
        const { save, p1, p2 } = setup()
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        const env = useEnvStore()
        env.activePt = p1

        env.delActivePt()
        // 挂起：什么都没删，弹窗弹出
        expect(save.points.map(p => p.id)).toEqual([1, 2, 3])
        expect(useSelectionDeletePromptStore().promptShow).toBe(true)

        // 模拟组件确认流程：回写设置 + take 执行所选
        useEditorLocalConfigStore().selectionDeleteBehavior = 'all'
        useSelectionDeletePromptStore().take('all')?.()
        expect(save.points.map(p => p.id)).toEqual([3])
        expect(selectionStore.selected.size).toBe(0)
        expect(env.activePt).toBeUndefined()
    })

    it('未选择：确认“仅删一个”后只删目标元素，选区其余保留', () => {
        const { save, p1, p2 } = setup()
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        const env = useEnvStore()
        env.activePt = p1

        env.delActivePt()
        expect(useSelectionDeletePromptStore().promptShow).toBe(true)

        useEditorLocalConfigStore().selectionDeleteBehavior = 'single'
        useSelectionDeletePromptStore().take('single')?.()
        expect(save.points.map(p => p.id)).toEqual([2, 3])
        expect(selectionStore.selected.size).toBe(1)
        expect(useSelectionDeletePromptStore().promptShow).toBe(false)
    })

    it('已选“仅删一个”：直接删除，不弹窗', () => {
        const { save, p1, p2 } = setup()
        useEditorLocalConfigStore().selectionDeleteBehavior = 'single'
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        const env = useEnvStore()
        env.activePt = p1

        env.delActivePt()
        expect(save.points.map(p => p.id)).toEqual([2, 3])
        expect(useSelectionDeletePromptStore().promptShow).toBe(false)
    })

    it('已选“全部删除”：删除整个选区（含文本标签），不弹窗', () => {
        const { save, p1, p2, t1, t2 } = setup()
        useEditorLocalConfigStore().selectionDeleteBehavior = 'all'
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        selectionStore.selected.add(t1)
        selectionStore.selected.add(t2)
        const env = useEnvStore()
        env.activePt = p2

        env.delActivePt()
        expect(save.points.map(p => p.id)).toEqual([3])
        expect(save.textTags.length).toBe(0)
        expect(selectionStore.selected.size).toBe(0)
        expect(useSelectionDeletePromptStore().promptShow).toBe(false)
    })

    it('目标不在选区/选区不足 2 个：直接删除，不弹窗', () => {
        const { save, p1, p2 } = setup()
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p2) // 只有 1 个
        const env = useEnvStore()
        env.activePt = p1

        env.delActivePt()
        expect(save.points.map(p => p.id)).toEqual([2, 3])
        expect(useSelectionDeletePromptStore().promptShow).toBe(false)
    })

    it('文本标签删除走同一分发（delActiveTextTag，single 仅删自身）', () => {
        const { save, t1, t2 } = setup()
        useEditorLocalConfigStore().selectionDeleteBehavior = 'single'
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(t1)
        selectionStore.selected.add(t2)
        const env = useEnvStore()
        env.activeTextTag = t1

        env.delActiveTextTag()
        expect(save.textTags.map(t => t.id)).toEqual([91])
        expect(selectionStore.selected.size).toBe(1)
    })

    it('拖到删除区触发弹窗挂起：清掉拖动状态，确认“仅删一个”后其余元素位置不变', () => {
        const { save, p1, p2 } = setup()
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        const env = useEnvStore()
        env.activePt = p1
        // 模拟拖动：delta 记录为 [10, 10]
        selectionStore.draggingStart(p1, [0, 0])
        selectionStore.draggingDrag(p1, [10, 10])

        env.delActivePt()
        expect(useSelectionDeletePromptStore().promptShow).toBe(true)
        // moveEndHandler 删除区收尾：不提交拖动，只清拖动状态（否则 delta 残留会让
        // selectionCvsWorker 把其余元素持续画在偏移位置上）
        selectionStore.draggingRollback()
        expect(p2.pos).toEqual([20, 20])
        expect(selectionStore.draggingDelta).toBeUndefined()

        // 确认“仅删一个”：只删被拖元素
        useEditorLocalConfigStore().selectionDeleteBehavior = 'single'
        useSelectionDeletePromptStore().take('single')?.()
        expect(save.points.map(p => p.id)).toEqual([2, 3])
        expect(p2.pos).toEqual([20, 20])
    })

    it('无弹窗（此前已选“仅删一个”）：拖删后清掉拖动状态，其余元素原位且不残留 delta', () => {
        const { save, p1, p2 } = setup()
        useEditorLocalConfigStore().selectionDeleteBehavior = 'single'
        const selectionStore = useSelectionStore()
        selectionStore.selected.add(p1)
        selectionStore.selected.add(p2)
        const env = useEnvStore()
        env.activePt = p1
        selectionStore.draggingStart(p1, [0, 0])
        selectionStore.draggingDrag(p1, [10, 10])

        env.delActivePt()
        // moveEndHandler 删除区收尾（droppedInDiscard 分支）
        selectionStore.draggingRollback()
        expect(save.points.map(p => p.id)).toEqual([2, 3])
        expect(p2.pos).toEqual([20, 20])
        expect(selectionStore.draggingDelta).toBeUndefined()
        expect(useSelectionDeletePromptStore().promptShow).toBe(false)
    })
})
