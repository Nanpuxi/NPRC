// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useCustomToolStore, setCustomToolSessionFactory, setCustomToolApplyDepsForTest, setCustomToolCodeFetcherForTest } from 'aarc-core/models/stores/customToolStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { getCustomTool, unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { buildSandboxToolCode, CustomToolSessionLike } from 'aarc-core/models/customTool/sandboxHost'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { resetIdCounter, createEmptySave, createPoint } from '../helpers/saveFactory'

/** 与 staStyleStore.test.ts 相同的本地会话工厂：真实 prelude/epilogue + new Function */
function localSessionFactory(code: string, onFatal: (msg: string) => void): CustomToolSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxToolCode(code)
        const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: unknown) => Promise<void>)(
            (n, o) => { registered[n] = o }, { emitFile: () => Promise.resolve() })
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

/** 注入 url→代码 的拉取器：返回上传格式的 JSON 包装（顺带覆盖解包路径） */
function useCodeFetcher(codes: Record<string, string>) {
    setCustomToolCodeFetcherForTest(async (url) => {
        const code = codes[url]
        if (code === undefined)
            throw new Error(`HTTP 404（${url}）`)
        return JSON.stringify([{ name: '', code }])
    })
}

const goodScript = (displayName: string) => `
register('customTool', {
    id: 'test-tool',
    displayName: '${displayName}'
})
`
const badScript = 'var x = 1;' // 未注册 customTool：握手失败

const usedKeys = ['res:1', 'res:2']

describe('customToolStore（工具资源引用化加载器）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
    })
    afterEach(() => {
        // 注册表是模块级单例，pinia 重建后 disposeAll 够不到旧 key，需显式注销
        setCustomToolCodeFetcherForTest(undefined)
        for (const k of usedKeys)
            unregisterCustomTool(k)
    })

    it('按 url 拉取并加载存档内的工具引用，单个失败不影响其他条目', async () => {
        useCodeFetcher({ good: goodScript('好工具'), bad: badScript })
        useSaveStore().save = createEmptySave({
            customTools: [
                { id: 1, name: '好', url: 'good' },
                { id: 2, name: '坏', url: 'bad' }
            ]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        expect(store.getStatusOf(1)?.state).toBe('ready')
        expect(store.getStatusOf(2)?.state).toBe('errored')
        expect(store.getStatusOf(2)?.errorMessage).toBeTruthy()
        expect(getCustomTool('res:1')?.displayName).toBe('好工具')
        expect(getCustomTool('res:1')?.id).toBe('res:1') // 派生 key，与脚本自报 id 解耦
        expect(getCustomTool('res:2')).toBeUndefined() // 未注册
    })

    it('拉取失败（网络/HTTP 错误）按条隔离 errored', async () => {
        useCodeFetcher({}) // 所有 url 404
        useSaveStore().save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'missing' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        expect(store.getStatusOf(1)?.state).toBe('errored')
        expect(store.getStatusOf(1)?.errorMessage).toContain('404')
    })

    it('url 未变时重复 ensure 不重建实例（不重复拉取）', async () => {
        let fetches = 0
        setCustomToolCodeFetcherForTest(async () => {
            fetches++
            return JSON.stringify([{ name: '', code: goodScript('测试工具') }])
        })
        useSaveStore().save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'a' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const first = getCustomTool('res:1')
        await store.ensureAllLoaded()
        expect(getCustomTool('res:1')).toBe(first)
        expect(fetches).toBe(1)
    })

    it('url 变化时重载（新实例替换注册表项，操作值保留）', async () => {
        useCodeFetcher({ a: goodScript('旧工具'), b: goodScript('新工具') })
        const save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'a' }]
        })
        useSaveStore().save = save
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const first = getCustomTool('res:1')
        store.valuesOf('res:1') // 初始化持久化值
        save.customTools![0].url = 'b'
        await store.ensureAllLoaded()
        const second = getCustomTool('res:1')
        expect(second).not.toBe(first)
        expect(second?.displayName).toBe('新工具')
    })

    it('操作值持久化在 config.customToolParams（UI 直写即落 save 配置）', async () => {
        useCodeFetcher({ a: `
register('customTool', {
    id: 'p', displayName: '参数工具',
    ui: [
        { kind: 'param', name: 'n', type: 'number', default: 1 },
        { kind: 'list', name: 'rules', min: 1, max: 3,
          fields: [{ name: 'kw', type: 'string', default: '' }] }
    ]
})
` })
        useSaveStore().save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'a' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        //按声明初始化（list 补 min 个默认元素），写入 config 持久化 map
        expect(store.valuesOf('res:1')).toEqual({ n: 1, rules: [{ kw: '' }] })
        expect(useConfigStore().config.customToolParams['res:1']).toEqual({ n: 1, rules: [{ kw: '' }] })
        //表单直写值 → 同一对象（config 响应式引用），无需同步动作
        store.valuesOf('res:1').n = 7
        expect(useConfigStore().config.customToolParams['res:1'].n).toBe(7)
    })

    it('条目移除后注销并清空状态与持久化值', async () => {
        useCodeFetcher({ a: goodScript('测试工具') })
        const save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'a' }]
        })
        useSaveStore().save = save
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        store.valuesOf('res:1')
        save.customTools = []
        await store.ensureAllLoaded()
        expect(getCustomTool('res:1')).toBeUndefined()
        expect(store.statuses.length).toBe(0)
        expect(useConfigStore().config.customToolParams['res:1']).toBeUndefined()
    })

    it('disposeAll 清空全部已加载工具', async () => {
        useCodeFetcher({ a: goodScript('测试工具') })
        useSaveStore().save = createEmptySave({
            customTools: [{ id: 1, name: '工具A', url: 'a' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        store.disposeAll()
        expect(getCustomTool('res:1')).toBeUndefined()
        expect(store.statuses.length).toBe(0)
    })

    it('runAction：action 返回值全链路应用（saveOps/files），操作值归一化', async () => {
        const depsCalls = { reset: 0, relaunch: 0, render: 0 }
        setCustomToolApplyDepsForTest({
            reset: () => { depsCalls.reset++ },
            relaunch: async () => { depsCalls.relaunch++ },
            render: () => { depsCalls.render++ }
        })
        const pt = createPoint(1, '旧名')
        useCodeFetcher({ act: `
register('customTool', {
    id: 'act', displayName: '动作',
    needs: ['points'],
    ui: [
        { kind: 'param', name: 'n', type: 'number', default: 1 },
        { kind: 'list', name: 'rules', min: 1, max: 3,
          fields: [{ name: 'kw', type: 'string', default: '' }] },
        { kind: 'action', name: 'go' }
    ],
    onAction(name, values, data){
        if(name !== 'go') return {}
        return {
            saveOps: [{ op: 'update', target: 'point', id: 1, patch: { name: values.rules[0].kw || '新名' } }],
            files: [{ name: 'r.txt', file: { type: 'text', content: 'n=' + values.n } }]
        }
    }
})
` })
        useSaveStore().save = createEmptySave({
            points: [pt],
            customTools: [{ id: 1, name: '动作工具', url: 'act' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        store.valuesOf('res:1').n = 7
        ;(store.valuesOf('res:1').rules as { kw: string }[])[0].kw = '改后'
        const r = await store.runAction('res:1', 'go')
        expect(r.error).toBeUndefined()
        expect(r.applied).toBe(1)
        expect(r.files).toBe(1)
        expect(pt.name).toBe('改后')
        expect(depsCalls).toEqual({ reset: 1, relaunch: 1, render: 1 })
        expect(store.filesOf('res:1')[0]).toMatchObject({ name: 'r.txt', type: 'text', content: 'n=7' })
        setCustomToolApplyDepsForTest(undefined)
    })

    it('runAction：action 抛错返回 error 且 save 未变', async () => {
        setCustomToolApplyDepsForTest({
            reset: () => {}, relaunch: async () => {}, render: () => {}
        })
        const pt = createPoint(1, '原名')
        useCodeFetcher({ bad: `
register('customTool', { id: 'bad', onAction(){ throw new Error('操作失败') } })
` })
        useSaveStore().save = createEmptySave({
            points: [pt],
            customTools: [{ id: 1, name: '坏工具', url: 'bad' }]
        })
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        const r = await store.runAction('res:1', 'go')
        expect(r.error).toBe('操作失败')
        expect(pt.name).toBe('原名')
        setCustomToolApplyDepsForTest(undefined)
    })
})
