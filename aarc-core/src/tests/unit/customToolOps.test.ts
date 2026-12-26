// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { validateToolSaveOps, validateToolFilePayload } from 'aarc-core/models/customTool/validate'
import { applyCustomToolSaveOps, ApplySaveOpsDeps } from 'aarc-core/models/customTool/applySaveOps'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { ControlPointDir, ControlPointSta } from 'aarc-core/models/save'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { resetIdCounter, createEmptySave, createPoint, createLine } from '../helpers/saveFactory'

describe('validateToolSaveOps（saveOps 白名单校验）', () => {
    it('合法 update op 通过', () => {
        const { ops, error } = validateToolSaveOps([
            { op: 'update', target: 'point', id: 1, patch: { pos: [10, 20], sta: 1 } },
            { op: 'update', target: 'line', id: 2, patch: { name: '一号线', width: 2 } }
        ])
        expect(error).toBeUndefined()
        expect(ops.length).toBe(2)
    })
    it('非数组/空数组/超上限拒绝', () => {
        expect(validateToolSaveOps({}).error).toContain('必须是数组')
        expect(validateToolSaveOps([]).error).toContain('为空')
        expect(validateToolSaveOps(new Array(5001).fill({ op: 'update', target: 'point', id: 1, patch: { sta: 1 } })).error).toContain('过多')
    })
    it('op/target 白名单', () => {
        expect(validateToolSaveOps([{ op: 'delete', target: 'point', id: 1, patch: { sta: 1 } }]).error).toContain("op:'update'")
        expect(validateToolSaveOps([{ op: 'update', target: 'pts', id: 1, patch: { sta: 1 } }]).error).toContain('target')
    })
    it('patch 字段白名单与逐字段值校验', () => {
        expect(validateToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: { id: 2 } }]).error).toContain('不允许修改字段 "id"')
        expect(validateToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: { pos: [1] } }]).error).toContain('pos')
        expect(validateToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: { pos: [1, Number.NaN] } }]).error).toContain('pos')
        expect(validateToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: { sta: 5 } }]).error).toContain('sta')
        expect(validateToolSaveOps([{ op: 'update', target: 'line', id: 1, patch: { width: 999 } }]).error).toContain('width')
        expect(validateToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: {} }]).error).toContain('patch 为空')
    })
    it('边界合法值通过（nullable 字符串/枚举/钳制域内值）', () => {
        const { error } = validateToolSaveOps([
            { op: 'update', target: 'point', id: 1, patch: { name: null, dir: 1, sta: 0, anchorX: -1, nameAngle: 3 } },
            { op: 'update', target: 'textTag', id: 2, patch: { pos: [0, 0], dropCapLength: 3, opacity: 0.5 } }
        ])
        expect(error).toBeUndefined()
    })
})

describe('validateToolFilePayload（emitFile 校验）', () => {
    it('合法 image/text 通过', () => {
        expect(validateToolFilePayload('a.png', { type: 'image', dataUrl: 'data:image/png;base64,AAAA' })).toBeUndefined()
        expect(validateToolFilePayload('a.txt', { type: 'text', content: 'hi' })).toBeUndefined()
    })
    it('文件名与类型分支', () => {
        expect(validateToolFilePayload('', { type: 'text', content: 'x' })).toContain('文件名')
        expect(validateToolFilePayload('a/b.txt', { type: 'text', content: 'x' })).toContain('路径')
        expect(validateToolFilePayload('../a.txt', { type: 'text', content: 'x' })).toContain('路径')
        expect(validateToolFilePayload('a.png', { type: 'image', dataUrl: 'http://x/y.png' })).toContain('base64')
        expect(validateToolFilePayload('a.bin', { type: 'binary', data: 1 })).toContain("type")
        expect(validateToolFilePayload('a.txt', { type: 'text' })).toContain('content')
    })
})

describe('applyCustomToolSaveOps（应用通路）', () => {
    let depsCalls: { reset: number, relaunch: number, render: number }
    let deps: ApplySaveOpsDeps
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        depsCalls = { reset: 0, relaunch: 0, render: 0 }
        deps = {
            reset: () => { depsCalls.reset++ },
            relaunch: async () => { depsCalls.relaunch++ },
            render: () => { depsCalls.render++ }
        }
    })

    it('原地 patch：元素引用不变、id 不变、字段更新', async () => {
        const pt = createPoint(1, '旧站名')
        const save = createEmptySave({ points: [pt] })
        useSaveStore().save = save
        const n = await applyCustomToolSaveOps(
            [{ op: 'update', target: 'point', id: 1, patch: { name: '新站名', pos: [99, 88] } }], deps)
        expect(n).toBe(1)
        expect(save.points[0]).toBe(pt)
        expect(pt.id).toBe(1)
        expect(pt.name).toBe('新站名')
        expect(pt.pos).toEqual([99, 88])
        expect(depsCalls).toEqual({ reset: 1, relaunch: 1, render: 1 })
    })

    it('引用缺失整体拒绝：抛错且 save 未变、副作用零调用', async () => {
        const pt = createPoint(1, '站')
        const save = createEmptySave({ points: [pt] })
        useSaveStore().save = save
        await expect(applyCustomToolSaveOps([
            { op: 'update', target: 'point', id: 1, patch: { name: 'A' } },
            { op: 'update', target: 'line', id: 999, patch: { name: 'B' } }
        ], deps)).rejects.toThrow('id=999')
        expect(pt.name).toBe('站')
        expect(depsCalls).toEqual({ reset: 0, relaunch: 0, render: 0 })
    })

    it('非法 ops 抛错且不触碰 save', async () => {
        const line = createLine([1])
        const save = createEmptySave({ lines: [line] })
        useSaveStore().save = save
        await expect(applyCustomToolSaveOps([{ op: 'update', target: 'line', id: line.id, patch: { pts: [] } }], deps))
            .rejects.toThrow('不允许修改字段')
        expect(line.pts).toEqual([1])
    })

    it('多目标混合应用（point/line/lineGroup/textTag）', async () => {
        const save = createEmptySave({
            points: [createPoint(1)],
            lines: [createLine([1])],
            lineGroups: [{ id: 1, lineType: 0 }],
            textTags: [{ id: 1, pos: [0, 0] }]
        })
        useSaveStore().save = save
        const n = await applyCustomToolSaveOps([
            { op: 'update', target: 'point', id: 1, patch: { sta: ControlPointSta.plain, dir: ControlPointDir.incline } },
            { op: 'update', target: 'line', id: save.lines[0].id, patch: { nameShort: '1' } },
            { op: 'update', target: 'lineGroup', id: 1, patch: { name: '组' } },
            { op: 'update', target: 'textTag', id: 1, patch: { text: '标签' } }
        ], deps)
        expect(n).toBe(4)
        expect(save.points[0].sta).toBe(ControlPointSta.plain)
        expect(save.lineGroups![0].name).toBe('组')
        expect(save.textTags[0].text).toBe('标签')
    })

    it('无装载存档抛错', async () => {
        await expect(applyCustomToolSaveOps([{ op: 'update', target: 'point', id: 1, patch: { sta: 1 } }], deps))
            .rejects.toThrow('没有已装载')
    })
})
