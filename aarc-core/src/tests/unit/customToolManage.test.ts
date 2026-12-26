// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useCustomToolStore, setCustomToolSessionFactory, setCustomToolCodeFetcherForTest } from 'aarc-core/models/stores/customToolStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { getCustomTool, listCustomTools, unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { buildSandboxToolCode, CustomToolSessionLike, precheckCustomToolCode } from 'aarc-core/models/customTool/sandboxHost'
import { uploadCustomToolAsResource } from 'aarc-core/models/save/customToolResourceOps'
import { initUserFileUploader, UserFileResourceUploader } from 'aarc-core/models/save/lineStyleResourceOps'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { resetIdCounter, createEmptySave } from '../helpers/saveFactory'

/** 与 customToolStore.test.ts 相同的本地会话工厂：真实 prelude/epilogue + new Function */
function localSessionFactory(code: string, onFatal: (msg: string) => void): CustomToolSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxToolCode(code)
        const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, h: unknown) => Promise<void>)(
            (n, o) => { registered[n] = o }, { emitFile: () => { } })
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

/** 注入 url→代码 的拉取器（JSON 包装，覆盖解包路径） */
function useCodeFetcher(codes: Record<string, string>) {
    setCustomToolCodeFetcherForTest(async (url) => {
        const code = codes[url]
        if (code === undefined)
            throw new Error(`HTTP 404（${url}）`)
        return JSON.stringify([{ name: '', code }])
    })
}

const goodScript = (displayName: string) => `
register('customTool', { id: 'test-tool', displayName: '${displayName}' })
`
const drawScript = `register('customTool', { id: 't', layer: 'overAll',
    draw(d, c){ c.fillRect(0, 0, 1, 1) } })`

const usedKeys = ['res:1', 'res:2']

describe('customToolStore 启用/禁用（批次 D 剩余，config.customToolDisabled）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        useCodeFetcher({ a: goodScript('工具A'), b: goodScript('工具B') })
        useSaveStore().save = createEmptySave({
            customTools: [
                { id: 1, name: '工具A', url: 'a' },
                { id: 2, name: '工具B', url: 'b' }
            ]
        })
    })
    afterEach(() => {
        setCustomToolCodeFetcherForTest(undefined)
        useConfigStore().config.customToolDisabled = []
        for (const k of usedKeys)
            unregisterCustomTool(k)
    })

    it('禁用列表内的工具不加载（注册表/statuses 均不出现）', async () => {
        useConfigStore().config.customToolDisabled = ['res:1']
        await useCustomToolStore().ensureAllLoaded()
        expect(getCustomTool('res:1')).toBeUndefined()
        expect(getCustomTool('res:2')?.state).toBe('ready')
        const store = useCustomToolStore()
        expect(store.statuses.length).toBe(1)
        expect(store.statuses[0].key).toBe('res:2')
    })

    it('加载后禁用 → 下一次 ensureAllLoaded 卸载；移除禁用 → 重新加载', async () => {
        const store = useCustomToolStore()
        await store.ensureAllLoaded()
        expect(getCustomTool('res:1')?.state).toBe('ready')
        //禁用后卸载
        useConfigStore().config.customToolDisabled = ['res:1']
        await store.ensureAllLoaded()
        expect(getCustomTool('res:1')).toBeUndefined()
        expect(store.statuses.find(s => s.key === 'res:1')).toBeUndefined()
        //恢复启用后重新加载
        useConfigStore().config.customToolDisabled = []
        await store.ensureAllLoaded()
        expect(getCustomTool('res:1')?.state).toBe('ready')
    })
})

describe('precheckCustomToolCode（上传前握手预检）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        useSaveStore().save = createEmptySave({})
    })

    it('合法脚本通过；临时工具不留在注册表', async () => {
        const before = listCustomTools().length
        await precheckCustomToolCode(goodScript('预检'), localSessionFactory)
        expect(listCustomTools().length).toBe(before)
    })

    it('握手失败抛错（未注册/顶层错误）', async () => {
        await expect(precheckCustomToolCode('var x = 1;', localSessionFactory))
            .rejects.toThrow('工具脚本握手失败')
    })

    it('绘图能力声明在预检路径同样可达（canDraw 探测）', async () => {
        await precheckCustomToolCode(drawScript, localSessionFactory)
        // 能走到这里即握手成功（layer 白名单校验在握手内完成）
    })
})

describe('uploadCustomToolAsResource', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
    })

    it('打包 JSON 单元素数组并透传方形头像（type=customTool）', async () => {
        const calls: Parameters<UserFileResourceUploader>[0][] = []
        initUserFileUploader(async (req) => {
            calls.push(req)
            return 'ok'
        })
        const thumb = new Blob(['thumb-bytes'], { type: 'image/webp' })
        const res = await uploadCustomToolAsResource({
            name: '对齐工具', code: 'register(...)',
            summary: '简短描述', license: 'AGPL-3.0-only'
        }, thumb)
        expect(res).toBe('ok')
        expect(calls.length).toBe(1)
        const req = calls[0]
        expect(req.type).toBe('customTool')
        expect(req.fileName).toBe('customTool.json')
        expect(req.displayName).toBe('对齐工具')
        expect(req.thumb).toBe(thumb)
        const packed = JSON.parse(await req.file.text()) as Record<string, unknown>[]
        expect(packed.length).toBe(1)
        expect(packed[0].name).toBe('对齐工具')
        expect(packed[0].code).toBe('register(...)')
        expect(packed[0].summary).toBe('简短描述')
        expect(packed[0].license).toBe('AGPL-3.0-only')
        expect(packed[0].id).toBeUndefined()
    })

    it('缺省名兜底为未命名自定义工具；上传器返回原样透传', async () => {
        const calls: Parameters<UserFileResourceUploader>[0][] = []
        initUserFileUploader(async (req) => {
            calls.push(req)
            return 'canceled'
        })
        const res = await uploadCustomToolAsResource({ code: 'x' }, new Blob([]))
        expect(res).toBe('canceled')
        expect(calls[0].displayName).toBe('未命名自定义工具')
    })
})
