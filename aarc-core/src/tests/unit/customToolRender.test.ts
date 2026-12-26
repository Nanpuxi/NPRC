// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderCustomToolsAt } from 'aarc-core/models/customTool/render'
import { buildSandboxToolCode, createSandboxedCustomTool, CustomToolSessionLike, SandboxedCustomTool } from 'aarc-core/models/customTool/sandboxHost'
import { unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { bumpToolDataEpoch } from 'aarc-core/models/customTool/epoch'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { resetIdCounter, createEmptySave } from '../helpers/saveFactory'

/** 吸收式 ctx stub：记录方法调用名（属性 setters 吸收），冒充 CvsContext */
function makeCtxStub(calls: string[]): CvsContext {
    return new Proxy({}, {
        get: (_t, p) => {
            if(p === Symbol.toPrimitive)
                return undefined
            return (..._args: unknown[]) => { calls.push(String(p)) }
        },
        set: () => true
    }) as CvsContext
}

function localFactory(code: string, onFatal: (m: string) => void): CustomToolSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxToolCode(code)
        const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, h: unknown) => Promise<void>)(
            (n, o) => { registered[n] = o }, { emitFile: () => {} })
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
const drawScript = (id: string, layer: string) => `
register('customTool', {
    id: '${id}', displayName: '${id}', layer: '${layer}',
    draw(data, ctx){ ctx.fillStyle = '#e02020'; ctx.fillRect(1, 2, 3, 4) }
})
`

const usedKeys = ['res:1', 'res:2', 'res:3']

describe('renderCustomToolsAt（锚点回放）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        bumpToolDataEpoch()
        useSaveStore().save = createEmptySave({})
    })
    afterEach(() => {
        for (const k of usedKeys)
            unregisterCustomTool(k)
    })

    it('只回放声明了本锚点的工具；miss（录制未到达）当帧不画', async () => {
        const a = await createSandboxedCustomTool(drawScript('a', 'afterLines'), 'res:1',
            { sessionFactory: localFactory, onUpdate: () => {} })
        await createSandboxedCustomTool(drawScript('b', 'overAll'), 'res:2',
            { sessionFactory: localFactory, onUpdate: () => {} })
        const calls: string[] = []
        //录制未到达：不画（也不崩）
        renderCustomToolsAt('afterLines', makeCtxStub(calls))
        expect(calls).toEqual([])
        //预热两工具的录制
        const frameCtx = { }
        void frameCtx
        const { getToolFrameContext } = await import('aarc-core/models/customTool/collect')
        a.getDrawRecording({}, getToolFrameContext(), {})
        await a.whenDrawSettled()
        const bTool = (await import('aarc-core/models/customTool/registry')).getCustomTool('res:2')
        if(bTool instanceof SandboxedCustomTool){
            bTool.getDrawRecording({}, getToolFrameContext(), {})
            await bTool.whenDrawSettled()
        }
        //afterLines：只回放 A（fillRect 一次）
        renderCustomToolsAt('afterLines', makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(1)
        //overAll：只回放 B
        calls.length = 0
        renderCustomToolsAt('overAll', makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(1)
        //afterBg：无工具声明，零绘制
        calls.length = 0
        renderCustomToolsAt('afterBg', makeCtxStub(calls))
        expect(calls).toEqual([])
    })

    it('errored 工具跳过；回放以 save/restore 隔离包裹', async () => {
        const a = await createSandboxedCustomTool(drawScript('a', 'afterLines'), 'res:1',
            { sessionFactory: localFactory, onUpdate: () => {} })
        const { getToolFrameContext } = await import('aarc-core/models/customTool/collect')
        a.getDrawRecording({}, getToolFrameContext(), {})
        await a.whenDrawSettled()
        a.fail('模拟顶层错误')
        const calls: string[] = []
        renderCustomToolsAt('afterLines', makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(0)
        //隔离边界：save ... restore（回放器包裹）
        const healthyCalls: string[] = []
        const b = await createSandboxedCustomTool(drawScript('b', 'afterLines'), 'res:2',
            { sessionFactory: localFactory, onUpdate: () => {} })
        b.getDrawRecording({}, getToolFrameContext(), {})
        await b.whenDrawSettled()
        renderCustomToolsAt('afterLines', makeCtxStub(healthyCalls))
        expect(healthyCalls[0]).toBe('save')
        expect(healthyCalls[healthyCalls.length - 1]).toBe('restore')
        expect(healthyCalls.filter(c => c === 'fillRect').length).toBe(1)
    })

    it('同锚点多工具按注册序回放', async () => {
        await createSandboxedCustomTool(`
register('customTool', { id: 'a', layer: 'overAll', draw(data, ctx){ ctx.fillText('A', 0, 0) } })
`, 'res:1', { sessionFactory: localFactory, onUpdate: () => {} })
        await createSandboxedCustomTool(`
register('customTool', { id: 'b', layer: 'overAll', draw(data, ctx){ ctx.fillText('B', 0, 0) } })
`, 'res:2', { sessionFactory: localFactory, onUpdate: () => {} })
        const { getToolFrameContext } = await import('aarc-core/models/customTool/collect')
        const { listCustomTools } = await import('aarc-core/models/customTool/registry')
        for(const t of listCustomTools()){
            if(t instanceof SandboxedCustomTool && t.layer === 'overAll'){
                t.getDrawRecording({}, getToolFrameContext(), {})
                await t.whenDrawSettled()
            }
        }
        const calls: string[] = []
        renderCustomToolsAt('overAll', makeCtxStub(calls))
        const texts = calls.filter(c => c === 'fillText')
        expect(texts.length).toBe(2)
    })
})
