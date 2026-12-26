// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, afterEach } from 'vitest'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { useActiveCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/activeCvsDispatcher'
import {
    SandboxedStaStyle, StaStyleSessionLike, createSandboxedStaStyle
} from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import {
    CustomToolSessionLike, SandboxedCustomTool, createSandboxedCustomTool
} from 'aarc-core/models/customTool/sandboxHost'
import { unregisterCustomTool } from 'aarc-core/models/customTool/registry'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { registerFakeCanvas } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createPoint, createLine } from '../../helpers/saveFactory'
import {
    fullViewRect, defaultPerfFrame, blockGeometry, applyViewEnv, ensureNodeEnvStubs
} from 'aarc-core/tests/lab/perfLabDriver'

/**
 * 回归测试（2026-12-07）：沙箱资源在场时，选中点/拖动点不应引起 mainCvs
 * 额外整帧渲染。设计：选中+拖动期间仅 activeCvs 渲染，mainCvs 维持不动；
 * 拖动结束的 pureClick 提交渲染是唯一例外（设计内）；激活期间被跳过的
 * 沙箱录制到达渲染挂起，在点空白（激活结束）时统一拣拾。
 * 修复前实测（demo 构成）：选中 2 次、拖动 3 次整帧渲染，来源为
 * envStore.sandboxUpdateRerender 门控不含"激活对象静止在位"（修复 A）；
 * customTool activeOverlay 通道的 onUpdate 整帧渲染多余（修复 D：到达不调
 * onUpdate，50ms tick 自动回放）且在途期间同键重复积累（修复 B：inFlightKey 去重）；
 * 拖动提交渲染后段才补齐 nameP 造成点签名漂移、补录批次到达再渲染一次
 * （修复 C：pureClickHandler 渲染块前 ensureNamePosFilled）。
 * 计数手段：包装 envStore.rerender / rerenderNonEditing 记录调用——
 * mainCvs 的全部 DOM 路径渲染入口只有这两个（dispatcher 注入）。
 * 驱动方式同 perfLabEdit（fake div 事件表触发 envStore 监听）。
 */

const createdStyles: SandboxedStaStyle[] = []
const createdTools: SandboxedCustomTool[] = []
const customIntr = [
    { op: 'set', p: 'fillStyle', v: '#123456' },
    { op: 'call', m: 'fillRect', args: [0, 0, 4, 4] }
]
function makeFakeSessionFactory(){
    return (_code: string, _onFatal: (m: string) => void, _timeout: number): StaStyleSessionLike => ({
        invoke(path: string, ...args: unknown[]){
            return Promise.resolve().then(() => {
                if(path === 'staStyleHost.styleMeta')
                    return { id: 'fake', displayName: 'Fake' }
                if(path === 'staStyleHost.drawPoints')
                    return (args[0] as unknown[]).map(() => customIntr)
                if(path === 'staStyleHost.styleMetas')
                    return (args[0] as unknown[]).map(() => ({}))
                throw new Error(`未知调用: ${path}`)
            })
        },
        terminate(){}
    })
}

/** 假 customTool 会话（demo 的 lab-follow 同型：activeOverlay 锚点）；
 *  draw 带延迟以模拟生产 iframe 沙箱的 postMessage 往返（> activeCvs 50ms tick） */
function makeFakeToolSessionFactory(delayMs: number, counter: { drawCalls: number }){
    return (_code: string, _onFatal: (m: string) => void, _timeout: number): CustomToolSessionLike => ({
        invoke(path: string, ..._args: unknown[]){
            if(path === 'customToolHost.toolMeta')
                return Promise.resolve({
                    id: 'fake-follow', displayName: 'FakeFollow',
                    layer: 'activeOverlay', canDraw: true, canAction: false, ui: [], needs: []
                })
            if(path === 'customToolHost.draw'){
                counter.drawCalls++
                return new Promise(r => setTimeout(() => r([]), delayMs))
            }
            throw new Error(`未知调用: ${path}`)
        },
        terminate(){}
    })
}

const flush = async () => { for(let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0)) }

afterEach(() => {
    for(const s of createdStyles.splice(0)){
        unregisterStaStyle(s.id)
        s.dispose()
    }
    for(const t of createdTools.splice(0)){
        unregisterCustomTool(t.id)
        t.dispose()
    }
})

interface RenderCall { kind: string, stack: string }

async function setupReproEnv(withActiveOverlayTool = false) {
    ensureNodeEnvStubs()
    resetIdCounter()
    createTestPinia()
    const toolDrawCounter = { drawCalls: 0 }
    const sb = await createSandboxedStaStyle('// code', 'sb1', {
        sessionFactory: makeFakeSessionFactory()
    })
    createdStyles.push(sb)
    if(withActiveOverlayTool){
        const tool = await createSandboxedCustomTool('// code', 'ct1', {
            sessionFactory: makeFakeToolSessionFactory(40, toolDrawCounter)
        })
        createdTools.push(tool)
    }
    const save = createEmptySave({
        points: [
            { ...createPoint(1, '甲站'), pos: [400, 400] },
            { ...createPoint(2, '乙站'), pos: [600, 400] }
        ],
        lines: [createLine([1, 2], { id: 11 })],
        meta: { textTagIconsVersion: 1 }
    })
    const saveStore = useSaveStore()
    saveStore.save = save
    const configStore = useConfigStore()
    configStore.readConfigFromSave()
    configStore.config.staStyleChain = [sb.id]

    const geo = blockGeometry(saveStore.cvsWidth, saveStore.cvsHeight, fullViewRect(), defaultPerfFrame, 1)
    const dom = applyViewEnv(fullViewRect(), defaultPerfFrame, geo)
    const { createCanvas } = await import('@napi-rs/canvas')
    const mainCvs = createCanvas(geo.canvasWidth, geo.canvasHeight)
    const mainCtx2d = mainCvs.getContext('2d') as unknown as CanvasRenderingContext2D
    const activeCvs = createCanvas(geo.canvasWidth, geo.canvasHeight)
    const activeCtx2d = activeCvs.getContext('2d') as unknown as CanvasRenderingContext2D
    registerFakeCanvas('main0', mainCtx2d)
    registerFakeCanvas('active0', activeCtx2d)
    const dispatcher = useMainCvsDispatcher()
    const activeDispatcher = useActiveCvsDispatcher()
    const envStore = useEnvStore()

    // 渲染计数（在 dispatcher 注入之后包装）
    const calls: RenderCall[] = []
    const origR = envStore.rerender
    envStore.rerender = (a?: number[], b?: number[]) => {
        calls.push({ kind: 'rerender', stack: new Error().stack ?? '' })
        origR(a, b)
    }
    const origRN = envStore.rerenderNonEditing
    envStore.rerenderNonEditing = () => {
        calls.push({ kind: 'rerenderNonEditing', stack: new Error().stack ?? '' })
        origRN()
    }

    envStore.init()
    // 冷渲染（注入 ctx，登记命中矩形/undo 基线），之后 flush 让首批录制到达
    dispatcher.renderMainCvs({
        movedStaNames: undefined,
        ctx: new CvsContext(new CvsBlock(geo.scale, geo.x, geo.y, mainCtx2d))
    })
    await flush()

    const frameStore = useCvsFrameStore()
    const toClient = (pos: [number, number]) => {
        const c = frameStore.translateToClient(pos)
        if(!c)
            throw new Error('translateToClient 返回空')
        return c
    }
    const MouseEventCtor = (globalThis as Record<string, unknown>).MouseEvent as
        new (type: string, init: { clientX: number, clientY: number, buttons: number }) => MouseEvent
    const mkEv = (clientCoord: [number, number]) =>
        new MouseEventCtor('mouse', {
            clientX: clientCoord[0], clientY: clientCoord[1], buttons: 1
        })
    const activeCtx = new CvsContext(new CvsBlock(geo.scale, geo.x, geo.y, activeCtx2d))
    const click = (pos: [number, number]) => {
        const c = toClient(pos)
        dom.fire('mousedown', mkEv(c))
        dom.fire('mouseup', mkEv(c))
    }
    return { saveStore, envStore, dom, toClient, mkEv, click, activeDispatcher, activeCtx, calls,
        toolDrawCounter }
}

function countByKind(calls: RenderCall[]){
    return calls.reduce<Record<string, number>>((m, x) => {
        m[x.kind] = (m[x.kind] ?? 0) + 1
        return m
    }, {})
}
function printCalls(label: string, calls: RenderCall[]){
    process.stdout.write(`[repro] ${label} ${calls.length} 次 ${JSON.stringify(countByKind(calls))}\n`
        + calls.map(x => x.stack.split('\n').slice(1, 8).join('\n') + '\n---').join('\n'))
}

describe('沙箱资源在场：选中/拖动点的 mainCvs 渲染计数（修复 A 回归）', () => {
    it('选中一个点后 flush：0 次 mainCvs 渲染', async () => {
        const env = await setupReproEnv()
        env.calls.length = 0
        env.click([400, 400])
        await flush()
        printCalls('选中渲染', env.calls)
        expect(env.calls.length).toBe(0)
    })

    it('demo 构成（activeOverlay 工具在场）：选中点 0 渲染且仅 1 次 draw 往返（修复 B/D）；点空白 0 渲染', async () => {
        const env = await setupReproEnv(true)
        env.calls.length = 0
        env.click([400, 400])
        expect(env.envStore.activePt?.id).toBe(1)
        //生产：watch(somethingActive) 立即渲染一次 active 层；liveKey 含 activePt → 变签名
        env.activeDispatcher.renderActiveCvs(env.activeCtx)
        //draw 延迟 40ms（模拟 iframe 往返）；30ms 时 activeCvs tick 第二次（请求仍在途）
        await new Promise(r => setTimeout(r, 30))
        env.activeDispatcher.renderActiveCvs(env.activeCtx)
        await new Promise(r => setTimeout(r, 120))
        printCalls('选中(含工具)渲染', env.calls)
        //修复 D：activeOverlay 通道到达不调 onUpdate，0 次 mainCvs 渲染
        expect(env.calls.length).toBe(0)
        //修复 B：在途期间同键不重复积累——两次 tick 只产生 1 次 draw 往返
        expect(env.toolDrawCounter.drawCalls).toBe(1)

        //点空白：activeOverlay 录制不挂起也不渲染（修复 D 后无挂起标志可拣拾）
        env.calls.length = 0
        env.click([200, 200])
        await flush()
        printCalls('点空白渲染', env.calls)
        expect(env.calls.length).toBe(0)
    })

    it('选中后拖动一个点：拖动全程仅 1 次提交渲染（pureClick）；点空白时挂起拣拾', async () => {
        const env = await setupReproEnv()
        //先点击选中（生产流程：pureClick 置 activePt，拖动须先激活）
        env.click([400, 400])
        await flush()
        env.calls.length = 0
        const c = env.toClient([400, 400])
        env.dom.fire('mousedown', env.mkEv(c))
        expect(env.envStore.movingPoint).toBe(true)
        for(let i = 1; i <= 3; i++){
            const mc = env.toClient([400 + i * 2, 400 + i * 2])
            env.dom.fire('mousemove', env.mkEv(mc))
            //生产语义：拖动中实时反馈走 active 层（Cvs.vue 的 interval）
            env.activeDispatcher.renderActiveCvs(env.activeCtx)
        }
        env.dom.fire('mouseup', env.mkEv(c))
        await flush()
        printCalls('拖动渲染', env.calls)
        //仅 pureClick 提交渲染（设计内）；录制批次到达因点仍激活被跳过并挂起
        expect(env.envStore.activePt?.id).toBe(1)
        expect(countByKind(env.calls)).toEqual({ rerender: 1 })

        //点空白：激活结束，挂起渲染拣拾；修复 C 后提交渲染已含补齐的 nameP，
        //拣拾渲染签名不再漂移，补录批次到达即命中缓存，仅拣拾本身这一次渲染
        env.calls.length = 0
        env.click([200, 200])
        await flush()
        printCalls('拖动后点空白渲染', env.calls)
        expect(countByKind(env.calls)).toEqual({ rerenderNonEditing: 1 })

        //拣拾完成后再 flush：不再有任何渲染（级联终止）
        env.calls.length = 0
        await flush()
        expect(env.calls.length).toBe(0)
    })
})
