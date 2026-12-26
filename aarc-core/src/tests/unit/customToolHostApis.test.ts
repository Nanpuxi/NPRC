// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { isReactive, reactive } from 'vue'
import { useCustomToolStore, setCustomToolSessionFactory, setCustomToolCodeFetcherForTest } from 'aarc-core/models/stores/customToolStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore'
import { unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { applyToolSelect, applyToolFocusView } from 'aarc-core/models/customTool/applyViewOps'
import { validateToolSelectPayload, validateToolFocusViewPayload } from 'aarc-core/models/customTool/validate'
import { buildSandboxToolCode, createSandboxedCustomTool, CustomToolSessionLike } from 'aarc-core/models/customTool/sandboxHost'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { ensureDomStub } from '../helpers/domStub'
import { resetIdCounter, createEmptySave, createPoint, createLine } from '../helpers/saveFactory'

/**
 * §12 toolHost.select / toolHost.focusView（docs/diy-custom-tool/README.md §12）：
 * 视图状态 apis 的宿主应用验证——真实 runAction 通路（本地 eval 会话的 toolHost
 * 接 applyViewOps 真实实现，与 lab 驱动同口径）。
 */

ensureDomStub()

/** 本地会话工厂：toolHost.select/focusView 接真实 applyViewOps（生产由 customToolStore 接线） */
function localSessionFactory(code: string, onFatal: (msg: string) => void): CustomToolSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxToolCode(code)
        const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, h: unknown) => Promise<void>)(
            (n, o) => { registered[n] = o },
            {
                emitFile: () => { },
                select: (p: unknown) => {
                    const err = validateToolSelectPayload(p)
                    if (err) throw new Error(err)
                    applyToolSelect(p as never)
                },
                focusView: (p: unknown) => {
                    const err = validateToolFocusViewPayload(p)
                    if (err) throw new Error(err)
                    applyToolFocusView(p as never)
                }
            })
        done.catch(e => onFatal(e instanceof Error ? e.message : String(e)))
    } catch (e) {
        onFatal(e instanceof Error ? e.message : String(e))
    }
    return {
        async invoke(path: string, ...args: unknown[]) {
            const parts = path.split('.')
            let target: unknown = registered[parts[0]]
            for (let i = 1; i < parts.length; i++)
                target = (target as Record<string, unknown>)?.[parts[i]]
            if (typeof target !== 'function')
                throw new Error('未知路径: ' + path)
            return (target as (...a: unknown[]) => unknown)(...args)
        },
        terminate() { }
    }
}
setCustomToolSessionFactory(localSessionFactory)

function useCode(code: string) {
    setCustomToolCodeFetcherForTest(async () => JSON.stringify([{ name: '', code }]))
}

const viewScript = `
register('customTool', {
    id: 'view-ops', displayName: '视图操作',
    needs: ['points', 'lines'],
    ui: [{ kind: 'action', name: 'pick', label: '选中' },
         { kind: 'action', name: 'pickAdd', label: '加选' },
         { kind: 'action', name: 'bad', label: '坏id' },
         { kind: 'action', name: 'badShape', label: '坏结构' },
         { kind: 'action', name: 'focusLine', label: '聚焦线路' }],
    onAction(name, values, data) {
        const pts = data.points || []
        if (name === 'pick') {
            toolHost.select({ activePtId: pts[0]?.id, activeLineId: (data.lines || [])[0]?.id,
                ptIds: pts.slice(0, 2).map(p => p.id) })
            toolHost.focusView({ ptId: pts[0]?.id })
            return {}
        }
        if (name === 'pickAdd')
            toolHost.select({ ptIds: [pts[2]?.id], mode: 'add' })
        if (name === 'bad')
            toolHost.select({ ptIds: [pts[0]?.id, 99999] })
        if (name === 'badShape')
            toolHost.select(42)
        if (name === 'focusLine')
            toolHost.focusView({ lineId: (data.lines || [])[0]?.id })
        return {}
    }
})
`

function buildSave() {
    resetIdCounter()
    const p1 = createPoint(1, '甲')
    const p2 = createPoint(2, '乙')
    const p3 = createPoint(3, '丙')
    const save = createEmptySave({
        points: [p1, p2, p3],
        lines: [createLine([1, 2, 3])],
        textTags: [{ id: 90, pos: [10, 20], text: '签' }],
        customTools: [{ id: 1, name: '视图', url: 'view' }]
    })
    return { save, p1, p2, p3 }
}

describe('§12 toolHost.select / toolHost.focusView（视图状态 apis）', () => {
    beforeEach(() => {
        createTestPinia()
        useCode(viewScript)
        useSaveStore().save = buildSave().save
    })
    afterEach(() => {
        setCustomToolCodeFetcherForTest(undefined)
        unregisterCustomTool('res:1')
    })

    it('select replace + focusView：激活点/线、多选集合、cursorPos 就位', async () => {
        const save = useSaveStore().save!
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const r = await store.runAction('res:1', 'pick')
        expect(r.error).toBeUndefined()
        const env = useEnvStore()
        expect(env.activePt?.id).toBe(save.points[0].id)
        expect(env.activeLine?.id).toBe(save.lines[0].id)
        expect(env.cursorPos).toEqual([...save.points[0].pos])
        const { ptIds } = useSelectionStore().selectedIdSets()
        expect([...ptIds].sort((a, b) => a - b)).toEqual([save.points[0].id, save.points[1].id])
    })

    it('mode add：并入现有选区不清空', async () => {
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        await store.runAction('res:1', 'pick')
        const before = useSelectionStore().selectedIdSets().ptIds.size
        expect(before).toBe(2)
        const r = await store.runAction('res:1', 'pickAdd')
        expect(r.error).toBeUndefined()
        const { ptIds } = useSelectionStore().selectedIdSets()
        expect(ptIds.size).toBe(3)
    })

    it('引用存在性预检：坏 id 整体拒绝，选区与激活态不变', async () => {
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const r = await store.runAction('res:1', 'bad')
        expect(r.error).toContain('select：找不到 point id=99999')
        expect(useSelectionStore().selected.size).toBe(0)
        expect(useEnvStore().activePt).toBeUndefined()
    })

    it('结构非法：校验器报错进 action error', async () => {
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const r = await store.runAction('res:1', 'badShape')
        expect(r.error).toContain('select 载荷必须是对象')
    })

    it('focusView lineId：线路质心定位通路不抛错', async () => {
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const r = await store.runAction('res:1', 'focusLine')
        expect(r.error).toBeUndefined()
    })

    it('focusView 载荷校验：三选一违反即拒', () => {
        expect(validateToolFocusViewPayload({ pos: [1, 2], ptId: 3 })).toContain('三选一')
        expect(validateToolFocusViewPayload({ ptId: 3 })).toBeUndefined()
        expect(validateToolSelectPayload({ ptIds: [1, 'x'] })).toContain('整数 id')
        expect(validateToolSelectPayload({ ptIds: [1, 2], mode: 'add' })).toBeUndefined()
    })
})

describe('回归：进沙箱参数摊平（values 去响应式 Proxy，可 postMessage 结构化克隆）', () => {
    beforeEach(() => {
        createTestPinia()
    })
    afterEach(() => {
        for(const k of ['res:9'])
            unregisterCustomTool(k)
    })

    it('action 与 draw 两通路的 values invoke 前已转纯 JSON', async () => {
        const calls: { path: string, args: unknown[] }[] = []
        const recordingFactory = (code: string, onFatal: (m: string) => void): CustomToolSessionLike => {
            const inner = localSessionFactory(code, onFatal)
            return {
                async invoke(path: string, ...args: unknown[]) {
                    calls.push({ path, args })
                    return inner.invoke(path, ...args)
                },
                terminate() { inner.terminate() }
            }
        }
        const code = `
register('customTool', { id: 't', displayName: 't', layer: 'overAll',
    ui: [{ kind: 'action', name: 'go' }],
    draw(d, c){ c.fillRect(0, 0, 1, 1) },
    onAction(){ return {} } })
`
        const tool = await createSandboxedCustomTool(code, 'res:9',
            { sessionFactory: recordingFactory, onUpdate: () => { } })
        //pinia 响应式 values（复现 config.customToolParams 条目的真实形态）
        const reactiveValues = reactive({ n: 1, rules: [{ kw: '站' }] })
        await tool.action('go', reactiveValues, { points: [] })
        const act = calls.find(c => c.path === 'customToolHost.onAction')
        expect(isReactive(act!.args[1])).toBe(false)
        expect(() => structuredClone(act!.args[1])).not.toThrow()
        //draw 通路：miss → flush → invoke 的 values 同样摊平
        tool.getDrawRecording({ points: [] }, { exporting: false, transparentMode: false, cvsSize: [100, 100] } as never, reactiveValues)
        await tool.whenDrawSettled()
        const draw = calls.find(c => c.path === 'customToolHost.draw')
        expect(draw).toBeDefined()
        expect(isReactive(draw!.args[2])).toBe(false)
        expect(() => structuredClone(draw!.args[2])).not.toThrow()
    })
})
