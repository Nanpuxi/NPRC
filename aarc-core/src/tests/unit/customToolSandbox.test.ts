// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import {
    buildSandboxToolCode, createSandboxedCustomTool, CustomToolSessionLike
} from 'aarc-core/models/customTool/sandboxHost'
import { bumpToolDataEpoch, toolDataEpoch } from 'aarc-core/models/customTool/epoch'
import type { ToolFilePayload, ToolRenderFrameContext } from 'aarc-core/models/customTool/types'
import { createTestPinia } from '../helpers/piniaTestHelper'

/** 本地会话工厂：真实 prelude/epilogue + new Function 模拟参数注入；
 *  bag 捕获 emitFile 调用与 fatal（与 staStyleStore.test.ts 同款思路） */
function makeLocalFactory(bag: { files: { name: string, file: ToolFilePayload }[], fatals: string[] }) {
    return (code: string, onFatal: (msg: string) => void): CustomToolSessionLike => {
        const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
        const toolHost = { emitFile: (name: string, file: ToolFilePayload) => { bag.files.push({ name, file }) } }
        try {
            const full = buildSandboxToolCode(code)
            const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
            const done = (fn as (r: (n: string, o: never) => void, h: unknown) => Promise<void>)(
                (n, o) => { registered[n] = o }, toolHost)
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
}

const frame = (): ToolRenderFrameContext => ({
    exporting: false, transparentMode: false, cvsSize: [1000, 1000],
    palette: {
        bg: '#fff', mark: '#999', markActive: '#000', staFill: '#fff',
        exchange: '#000', linkMark: '#ccc',
        staSize: 6, staLineWidth: 2, bareSize: 3, bareLineWidth: 1, lineWidth: 4,
        nameFont: { fontSize: 10, color: '#000' }, nameSubFont: { fontSize: 8, color: '#333' }
    } as never
})

const drawScript = `
register('customTool', {
    id: 'draw-tool',
    displayName: '绘制工具',
    needs: ['points', 'cvsSize'],
    layer: 'afterTextTags',
    draw(data, ctx, f, values){
        ctx.fillStyle = '#e02020'
        ctx.fillRect(0, 0, values.size ?? 10, 10)
    }
})
`
const actionScript = `
register('customTool', {
    id: 'action-tool',
    displayName: '动作工具',
    needs: ['points'],
    ui: [
        { kind: 'param', name: 'n', type: 'number', default: 1 },
        { kind: 'action', name: 'go', label: '执行' },
        { kind: 'list', name: 'rules', min: 0, max: 3,
          fields: [{ name: 'kw', type: 'string', default: '' }] }
    ],
    onAction(name, values, data){
        if(name === 'bad') return { saveOps: [{ op: 'update', target: 'point', id: 1, patch: { id: 2 } }] }
        if(name === 'boom') throw new Error('脚本内部错误')
        toolHost.emitFile('result.txt', { type: 'text', content: 'n=' + values.n + ',rules=' + values.rules.length })
        return { saveOps: [{ op: 'update', target: 'point', id: 1, patch: { name: 'x' } }] }
    }
})
`

describe('SandboxedCustomTool（沙箱工具协议）', () => {
    beforeEach(() => {
        createTestPinia()
        bumpToolDataEpoch()
    })

    it('握手：ui/needs/layer 传达与校验降级', async () => {
        const tool = await createSandboxedCustomTool(actionScript, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        expect(tool.state).toBe('ready')
        expect(tool.canAction).toBe(true)
        expect(tool.canDraw).toBe(false)
        expect(tool.uiDecls.length).toBe(3)
        expect(tool.uiDecls[2]).toMatchObject({ kind: 'list', name: 'rules', min: 0, max: 3 })
        expect(tool.needs).toEqual(['points'])
        const drawTool = await createSandboxedCustomTool(drawScript, 'res:2', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        expect(drawTool.canDraw).toBe(true)
        expect(drawTool.layer).toBe('afterTextTags')
        expect(drawTool.uiDecls).toEqual([])
    })

    it('握手：非法 needs/layer 白名单过滤，不致命', async () => {
        const tool = await createSandboxedCustomTool(`
register('customTool', { id: 't', needs: ['points', 'hack', 'staRender'], layer: 'topMost' })
`, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        expect(tool.needs).toEqual(['points', 'staRender'])
        expect(tool.layer).toBeUndefined()
        expect(tool.state).toBe('ready')
    })

    it('draw：miss 当帧不画 → microtask 到达后命中；值变化重录', async () => {
        const tool = await createSandboxedCustomTool(drawScript, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        const f = frame(), data = { points: [] }, values = { size: 10 }
        expect(tool.getDrawRecording(data, f, values)).toBeUndefined()
        await tool.whenDrawSettled()
        const hit = tool.getDrawRecording(data, f, values)
        expect(Array.isArray(hit)).toBe(true)
        expect(hit!.length).toBeGreaterThan(0)
        //值变化 → 新键 miss → 再录
        expect(tool.getDrawRecording(data, f, { size: 20 })).toBeUndefined()
        await tool.whenDrawSettled()
        const hit2 = tool.getDrawRecording(data, f, { size: 20 })
        expect(hit2!.length).toBeGreaterThan(0)
    })

    it('draw：epoch 递增使缓存失效', async () => {
        const tool = await createSandboxedCustomTool(drawScript, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        const f = frame(), data = { points: [] }, values = { size: 10 }
        tool.getDrawRecording(data, f, values)
        await tool.whenDrawSettled()
        expect(tool.getDrawRecording(data, f, values)).toBeDefined()
        bumpToolDataEpoch()
        expect(tool.getDrawRecording(data, f, values)).toBeUndefined()
        await tool.whenDrawSettled()
        expect(tool.getDrawRecording(data, f, values)).toBeDefined()
        void toolDataEpoch
    })

    it('draw：单帧抛错缓存空录制（同键不再请求、非 errored）', async () => {
        const tool = await createSandboxedCustomTool(`
register('customTool', {
    id: 'flaky', layer: 'overAll',
    draw(){ if(!globalThis.__n) { globalThis.__n = 1; throw new Error('首帧爆炸') } return undefined }
})
`, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        const f = frame(), values = {}
        expect(tool.getDrawRecording({}, f, values)).toBeUndefined()
        await tool.whenDrawSettled()
        expect(tool.state).toBe('ready')
        const hit = tool.getDrawRecording({}, f, values)
        expect(hit).toEqual([]) //空录制 = 不画
    })

    it('draw：invoke 失败（超时/拒绝）→ errored 永久降级', async () => {
        const failing = (code: string, onFatal: (m: string) => void): CustomToolSessionLike => {
            const base = makeLocalFactory({ files: [], fatals: [] })(code, onFatal)
            return {
                async invoke(path: string, ...args: unknown[]) {
                    if(path === 'customToolHost.draw')
                        throw new Error('CALL_TIMEOUT')
                    return base.invoke(path, ...args)
                },
                terminate() { base.terminate() }
            }
        }
        const tool = await createSandboxedCustomTool(drawScript, 'res:1',
            { sessionFactory: failing, onUpdate: () => {} })
        tool.getDrawRecording({}, frame(), {})
        await tool.whenDrawSettled()
        expect(tool.state).toBe('errored')
        expect(tool.errorMessage).toContain('CALL_TIMEOUT')
        expect(tool.getDrawRecording({}, frame(), {})).toBeUndefined()
    })

    it('action：saveOps/files 校验通过，emitFile 经 toolHost api 到达宿主', async () => {
        const bag = { files: [] as { name: string, file: ToolFilePayload }[], fatals: [] as string[] }
        const tool = await createSandboxedCustomTool(actionScript, 'res:1', { sessionFactory: makeLocalFactory(bag), onUpdate: () => {} })
        const r = await tool.action('go', { n: 5, rules: [{ kw: 'a' }] }, { points: [] })
        expect(r.saveOps).toEqual([{ op: 'update', target: 'point', id: 1, patch: { name: 'x' } }])
        expect(bag.files.length).toBe(1)
        expect(bag.files[0]).toMatchObject({ name: 'result.txt', file: { type: 'text', content: 'n=5,rules=1' } })
    })

    it('action：坏 saveOps / 脚本抛错 均以抛错表达，工具保持 ready', async () => {
        const tool = await createSandboxedCustomTool(actionScript, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        await expect(tool.action('bad', {}, {})).rejects.toThrow('不允许修改字段')
        await expect(tool.action('boom', {}, {})).rejects.toThrow('脚本内部错误')
        expect(tool.state).toBe('ready')
    })

    it('action：ui 动态替换声明返回（已校验）', async () => {
        const tool = await createSandboxedCustomTool(`
register('customTool', {
    id: 'dyn', ui: [{ kind: 'param', name: 'a', type: 'number', default: 1 }],
    onAction(){ return { ui: [
        { kind: 'param', name: 'b', type: 'boolean', default: false },
        { kind: 'list', name: 'l', min: 1, max: 2, fields: [{ name: 'f', type: 'string', default: 'x' }] }
    ] } }
})
`, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        const r = await tool.action('whatever', {}, {})
        expect(r.uiDecls!.length).toBe(2)
        tool.setUiDecls(r.uiDecls!)
        expect(tool.uiDecls[0]).toMatchObject({ kind: 'param', name: 'b' })
    })

    it('action：动态 ui 全非法 → 抛错', async () => {
        const tool = await createSandboxedCustomTool(`
register('customTool', { id: 'dyn-bad', onAction(){ return { ui: [{ kind: 'nope', name: 'x' }] } } })
`, 'res:1', { sessionFactory: makeLocalFactory({ files: [], fatals: [] }), onUpdate: () => {} })
        await expect(tool.action('x', {}, {})).rejects.toThrow('无有效项')
    })
})
