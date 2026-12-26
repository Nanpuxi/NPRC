// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
    hasActiveOverlayTools, listDrawableSandboxedTools, renderActiveToolsAt, renderCustomToolsAt
} from 'aarc-core/models/customTool/render'
import { buildSandboxToolCode, createSandboxedCustomTool, CustomToolSessionLike, SandboxedCustomTool } from 'aarc-core/models/customTool/sandboxHost'
import { getCustomTool, unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { bumpToolDataEpoch } from 'aarc-core/models/customTool/epoch'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore'
import { useCustomToolStore, setCustomToolSessionFactory, setCustomToolCodeFetcherForTest } from 'aarc-core/models/stores/customToolStore'
import { useActiveCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/activeCvsDispatcher'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { ensureDomStub } from '../helpers/domStub'
import { resetIdCounter, createEmptySave, createPoint } from '../helpers/saveFactory'

ensureDomStub()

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

interface RecordedCall { path: string, args: unknown[] }

/** 记录 invoke 参数的本地假会话工厂（真实 prelude/epilogue 的 eval 验证同 customToolRender.test.ts） */
function recordingFactory(calls: RecordedCall[]) {
    return (code: string, onFatal: (m: string) => void): CustomToolSessionLike => {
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
                calls.push({ path, args })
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

const activeScript = (id: string) => `
register('customTool', {
    id: '${id}', displayName: '${id}', layer: 'activeOverlay', needs: ['points'],
    draw(data, ctx, frame){
        const pt = (data.points || [])[0]
        ctx.fillStyle = '#e02020'
        ctx.fillRect(pt ? pt.pos[0] : 0, pt ? pt.pos[1] : 0, 3, 4)
        if(frame.selection && frame.selection.activePtId)
            ctx.strokeRect(0, 0, 1, 1)
    }
})
`

const usedKeys = ['res:1', 'res:2']

/** 注入 url→代码 的拉取器（JSON 包装，覆盖解包路径） */
function useCodeFetcher(codes: Record<string, string>) {
    setCustomToolCodeFetcherForTest(async (url) => {
        const code = codes[url]
        if (code === undefined)
            throw new Error(`HTTP 404（${url}）`)
        return JSON.stringify([{ name: '', code }])
    })
}

describe('activeOverlay 通路（§11 activeCvs 实时钩子）', () => {
    beforeEach(() => {
        resetIdCounter()
        createTestPinia()
        bumpToolDataEpoch()
        useSaveStore().save = createEmptySave({})
    })
    afterEach(() => {
        setCustomToolCodeFetcherForTest(undefined)
        for (const k of usedKeys)
            unregisterCustomTool(k)
    })

    it('握手接受 activeOverlay 锚点；该工具不进 mainCvs 锚点回放与导出预热清单', async () => {
        await createSandboxedCustomTool(activeScript('a'), 'res:1',
            { sessionFactory: recordingFactory([]), onUpdate: () => { } })
        const tool = getCustomTool('res:1')
        expect(tool instanceof SandboxedCustomTool && tool.layer).toBe('activeOverlay')
        //mainCvs 锚点回放不含 activeOverlay 工具
        const calls: string[] = []
        renderCustomToolsAt('overAll', makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(0)
        //导出预热清单排除
        expect(listDrawableSandboxedTools().length).toBe(0)
    })

    it('miss 当 tick 不画；录制到达后下一 tick 回放（含 save/restore 隔离）', async () => {
        await createSandboxedCustomTool(activeScript('a'), 'res:1',
            { sessionFactory: recordingFactory([]), onUpdate: () => { } })
        const calls: string[] = []
        renderActiveToolsAt(makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(0)
        //active tick 内同步请求（microtask 合帧），等待 settle 后下一 tick 回放
        await new Promise<void>(r => queueMicrotask(() => r()))
        const tool = getCustomTool('res:1')
        if (tool instanceof SandboxedCustomTool)
            await tool.whenDrawSettled()
        renderActiveToolsAt(makeCtxStub(calls))
        expect(calls.filter(c => c === 'fillRect').length).toBe(1)
        expect(calls[0]).toBe('save')
        expect(calls[calls.length - 1]).toBe('restore')
    })

    it('实时签名：拖动坐标变化（不 bump epoch）触发重新请求且数据现收', async () => {
        const saveStore = useSaveStore()
        const pt = createPoint(1, '甲')
        saveStore.save!.points.push(pt)
        const calls: RecordedCall[] = []
        await createSandboxedCustomTool(activeScript('a'), 'res:1',
            { sessionFactory: recordingFactory(calls), onUpdate: () => { } })
        const tool = getCustomTool('res:1')
        if (!(tool instanceof SandboxedCustomTool))
            throw new Error('工具未注册')
        const env = useEnvStore()
        env.activePt = pt
        //第一 tick：miss → 请求
        renderActiveToolsAt(makeCtxStub([]))
        await tool.whenDrawSettled()
        renderActiveToolsAt(makeCtxStub([])) //缓存命中，无新请求
        const drawCalls1 = calls.filter(c => c.path === 'customToolHost.draw')
        expect(drawCalls1.length).toBe(1)
        //模拟拖动：pos 实时改、epoch 不 bump（mainCvs 未渲染）
        pt.pos = [555, 666]
        renderActiveToolsAt(makeCtxStub([])) //签名变化 → 重新请求
        await tool.whenDrawSettled()
        const drawCalls2 = calls.filter(c => c.path === 'customToolHost.draw')
        expect(drawCalls2.length).toBe(2)
        //第二次请求的数据快照必须是拖动后的现收值
        const secondData = drawCalls2[1].args[0] as { points: { pos: number[] }[] }
        expect(secondData.points[0].pos).toEqual([555, 666])
    })

    it('frame.selection 携带激活/多选 id 快照', async () => {
        const saveStore = useSaveStore()
        const ptA = createPoint(1, '甲')
        const ptB = createPoint(2, '乙')
        saveStore.save!.points.push(ptA, ptB)
        const calls: RecordedCall[] = []
        await createSandboxedCustomTool(activeScript('a'), 'res:1',
            { sessionFactory: recordingFactory(calls), onUpdate: () => { } })
        const tool = getCustomTool('res:1')
        if (!(tool instanceof SandboxedCustomTool))
            throw new Error('工具未注册')
        const env = useEnvStore()
        env.activePt = ptA
        env.movingPoint = true
        useSelectionStore().selected.add(ptB)
        renderActiveToolsAt(makeCtxStub([]))
        await tool.whenDrawSettled()
        const draw = calls.find(c => c.path === 'customToolHost.draw')
        const frame = draw!.args[1] as { selection?: { activePtId?: number, selectedPtIds: number[] } }
        expect(frame.selection?.activePtId).toBe(1)
        expect(frame.selection?.selectedPtIds).toEqual([2])
        //selection 在场时脚本画出了 strokeRect（脚本里 activePtId 存在即画）
        const calls2: string[] = []
        renderActiveToolsAt(makeCtxStub(calls2))
        expect(calls2.filter(c => c === 'strokeRect').length).toBe(1)
    })

    it('hasActiveOverlayTools 联动 noNeedActiveCvs（工具加载后空转短路解除）', async () => {
        const dispatcher = useActiveCvsDispatcher()
        expect(hasActiveOverlayTools()).toBe(false)
        expect(dispatcher.noNeedActiveCvs).toBe(true)
        //走真实加载路径：statuses 响应式更新驱动 noNeedActiveCvs 重算
        setCustomToolSessionFactory(recordingFactory([]))
        useCodeFetcher({ a: activeScript('a') })
        useSaveStore().save = createEmptySave({
            customTools: [{ id: 1, name: 'active工具', url: 'a' }]
        })
        await useCustomToolStore().ensureAllLoaded()
        expect(hasActiveOverlayTools()).toBe(true)
        expect(dispatcher.noNeedActiveCvs).toBe(false)
    })
})
