// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useStaStyleStore, setStaStyleSessionFactory } from 'aarc-core/models/stores/staStyleStore'
import { getStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { buildSandboxStyleCode, StaStyleSessionLike } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { resetIdCounter, createEmptySave } from '../helpers/saveFactory'

/** 与 sandboxStaStyle.test.ts 相同的本地会话工厂：真实 prelude/epilogue + new Function */
function localSessionFactory(code: string, onFatal: (msg: string) => void): StaStyleSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxStyleCode(code)
        const fn = new Function('register', 'call', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
            (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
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
setStaStyleSessionFactory(localSessionFactory)

const goodScript = (displayName: string) => `
register('staStyle', {
    id: 'test-style',
    displayName: '${displayName}',
    drawPoint(info, ctx){ ctx.fillRect(info.pos[0], info.pos[1], 4, 4) },
    drawCluster(info, layers){ layers.body.beginPath(); layers.body.stroke() }
})
`
const badScript = 'var x = 1;' // 未注册 staStyle：握手失败

const usedKeys = ['res:1', 'res:2', 'res:3']

describe('staStyleStore（样式资源加载器）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
    })
    afterEach(() => {
        // 注册表是模块级单例，pinia 重建后 disposeAll 够不到旧 key，需显式注销
        for (const k of usedKeys)
            unregisterStaStyle(k)
    })

    it('加载存档内的样式条目，以派生 key 注册（与脚本自报 id 解耦）', async () => {
        useSaveStore().save = createEmptySave({
            staStyles: [{ id: 1, name: '样式A', code: goodScript('测试样式') }]
        })
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        const style = getStaStyle('res:1')
        expect(style.id).toBe('res:1')
        expect(style.displayName).toBe('测试样式')
        expect(store.getStatusOf(1)?.state).toBe('ready')
    })

    it('单个脚本失败进入 errored，不影响其他条目', async () => {
        useSaveStore().save = createEmptySave({
            staStyles: [
                { id: 1, name: '好', code: goodScript('好样式') },
                { id: 2, name: '坏', code: badScript }
            ]
        })
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        expect(store.getStatusOf(1)?.state).toBe('ready')
        expect(store.getStatusOf(2)?.state).toBe('errored')
        expect(store.getStatusOf(2)?.errorMessage).toBeTruthy()
        expect(getStaStyle('res:1').displayName).toBe('好样式')
        expect(getStaStyle('res:2').id).toBe('default') // 未注册回退 default
    })

    it('代码未变时重复 ensure 不重建实例', async () => {
        useSaveStore().save = createEmptySave({
            staStyles: [{ id: 1, name: '样式A', code: goodScript('测试样式') }]
        })
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        const first = getStaStyle('res:1')
        await store.ensureAllLoaded()
        expect(getStaStyle('res:1')).toBe(first)
    })

    it('代码变化时重载（新实例替换注册表项）', async () => {
        const save = createEmptySave({
            staStyles: [{ id: 1, name: '样式A', code: goodScript('旧样式') }]
        })
        useSaveStore().save = save
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        const first = getStaStyle('res:1')
        save.staStyles![0].code = goodScript('新样式')
        await store.ensureAllLoaded()
        const second = getStaStyle('res:1')
        expect(second).not.toBe(first)
        expect(second.displayName).toBe('新样式')
    })

    it('条目移除后注销并回退 default', async () => {
        const save = createEmptySave({
            staStyles: [{ id: 1, name: '样式A', code: goodScript('测试样式') }]
        })
        useSaveStore().save = save
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        save.staStyles = []
        await store.ensureAllLoaded()
        expect(getStaStyle('res:1').id).toBe('default')
        expect(store.statuses.length).toBe(0)
    })

    it('disposeAll 清空全部已加载样式', async () => {
        useSaveStore().save = createEmptySave({
            staStyles: [{ id: 1, name: '样式A', code: goodScript('测试样式') }]
        })
        const store = useStaStyleStore()
        await store.ensureAllLoaded()
        store.disposeAll()
        expect(getStaStyle('res:1').id).toBe('default')
        expect(store.statuses.length).toBe(0)
    })
})
