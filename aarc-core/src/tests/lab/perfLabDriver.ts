// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'
import { ensureDomStub } from '../helpers/domStub'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs'
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { setTimeSpanRecorder, TimeSpanRecord } from 'aarc-core/utils/timeUtils/timeSpanClock'
import { createSandboxedTagStyle, SandboxedTagStyle } from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { tagStyleRegistryKeyOf, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { registerLabCjkFont } from './labCjkFont'
import { localSessionFactory } from './tagStyleLabDriver'

/**
 * 性能分析 lab 驱动（仿 staStyle/tagStyle/customTool 三个 lab 的模式）：
 * headless（node + @napi-rs/canvas）把真实存档整帧跑过 mainCvsDispatcher.renderMainCvs，
 * 经 timeSpanClock 的模块级 recorder 收集各步骤耗时，多次运行聚合成 avg/min/max，
 * 供 perfLab.test.ts 输出到命令行（vitest silent 会吞 console，报告走 process.stdout）。
 *
 * 场景能力：
 * - 全量（默认）：block 覆盖全图，量"缩小到全图"的渲染成本；
 * - 视口（viewRectInRatio）：block/画布/CvsBlock 按 useCvs.getCtx 同款公式构造，
 *   画布块像素尺寸恒定（随缩放不变，与编辑器一致）——线路省略（checkOmittableLine）、
 *   集群剔除（getClustersRenderingData）按 blockTotalBoundary 真实生效；
 *   cvsFrame/cvsCont 以假 div 桩注入 cvsFrameStore，使 lineShouldSimplify/站名/点的
 *   fob 阈值拿到真实缩放值（否则恒为"不简化"重路径）；
 * - 冷/热分离：首帧（缓存全冷）单独成列，与稳态 avg 并列，直接读出各级缓存的命中收益；
 * - 变更失效（mutate）：每次计时运行前把一个点的 pos 换引用微移， bust 签名/级联
 *   memo/formalize 缓存，量"编辑一次后整帧重渲染"的增量成本。
 *
 * 与编辑器内渲染的差异（分析时注意口径）：
 * - 不传 ctx 的 DOM 路径（getCtx/refreshBlocks/remoteRenderScheduler）全部绕过：
 *   渲染用"弃用画布"法（与 mainCvsDispatcher 的导出预热同法），ctx 由本驱动注入；
 * - suppressRenderedCallback 跳过 undo 栈/collab op 捕获（不计入渲染耗时）；
 * - 不跑 relaunchDerivedStores：node 无 fetch/Image 的图标/自定义工具加载环境，
 *   存档里的这类资源保持未加载，其加载与绘制开销不进报告；
 *   **例外（2026-11-29）**：存档带 tagStyles 条目时默认经本地 eval 会话真实加载
 *   沙箱标签样式（`PERF_LAB_TAGSTYLES=0` 关闭）——标签样式级联（组/线链）的
 *   性能剖析需要真实录制/回放开销进报告；加载后额外预热 3 帧并等待异步录制
 *   到达（计入 warmup 切片、不进计时），稳态帧即"录制命中回放"口径（与编辑器
 *   一致）；冷首帧仍是录制未到达的 defer 兜底口径；
 * - OffscreenCanvas 已垫 @napi-rs/canvas 最小实现（与样式 lab 同款）：
 *   纹理（pattern）正常烘焙渲染，开销计入"线路"步骤；
 * - block 无 bleed（生产 refreshBlocks 会把视口外扩 cvsRenderingBleed 再剔除）。
 */

/** 视口占全图比例（与 cvsBlocksControl 的 ratio 字段同义） */
export interface ViewRectInRatio {
    left: number
    top: number
    right: number
    bottom: number
}

/** 模拟的编辑器可视窗口（CSS px），画布块像素尺寸 = 窗口 × 分辨率比 */
export interface PerfFrame {
    w: number
    h: number
}

export const defaultPerfFrame: PerfFrame = { w: 1600, h: 900 }

/** 全图视口（默认口径） */
export function fullViewRect(): ViewRectInRatio {
    return { left: 0, top: 0, right: 1, bottom: 1 }
}

/** 解析 PERF_LAB_VIEWPORT（"left,top,right,bottom"，0..1 比例）；非法值返回 undefined */
export function parseViewRect(s: string | undefined): ViewRectInRatio | undefined {
    if (!s)
        return undefined
    const parts = s.split(',').map(x => Number(x.trim()))
    if (parts.length !== 4 || parts.some(v => !Number.isFinite(v)))
        return undefined
    const [left, top, right, bottom] = parts
    if (left < 0 || top < 0 || right > 1 || bottom > 1 || left >= right || top >= bottom)
        return undefined
    return { left, top, right, bottom }
}

/** 解析 PERF_LAB_FRAME（"1600x900"）；非法值返回 undefined */
export function parseFrame(s: string | undefined): PerfFrame | undefined {
    if (!s)
        return undefined
    const m = /^(\d+)\s*[x×,]\s*(\d+)$/i.exec(s.trim())
    if (!m)
        return undefined
    const w = Number(m[1]), h = Number(m[2])
    if (w < 16 || h < 16)
        return undefined
    return { w, h }
}

/**
 * block/画布几何：与 useCvs.getCtx（common/cvs.ts）逐行对齐——
 * pxColCount = widthRatio·cvsWidth；scale = canvasWidth/pxColCount；
 * offset = scale·cvsWidth·leftRatio。画布块像素 = 窗口 × 分辨率比（默认 2），
 * 随缩放不变——这正是"放大后渲染变快"的来源（绘制像素恒定 + 剔除生效）。
 */
export function blockGeometry(cvsWidth: number, cvsHeight: number,
    view: ViewRectInRatio, frame: PerfFrame, resolutionRatio: number) {
    const widthRatio = view.right - view.left
    const heightRatio = view.bottom - view.top
    const canvasWidth = Math.max(1, Math.round(frame.w * resolutionRatio))
    const canvasHeight = Math.max(1, Math.round(frame.h * resolutionRatio))
    const scale = canvasWidth / (widthRatio * cvsWidth)
    const x = scale * cvsWidth * view.left
    const y = scale * cvsHeight * view.top
    return { widthRatio, heightRatio, canvasWidth, canvasHeight, scale, x, y }
}

/**
 * 把视口装进两个状态源（须在 createTestPinia 且 saveStore 就绪后调用）：
 * - cvsBlocksControlStore.blocksControl：线路/集群剔除读 blockTotalBoundary；
 * - cvsFrameStore.initDoms 假 div 桩：getViewRectSideLengths 读 clientWidth/Height、
 *   translateFromClient/translateToClient 读 scrollLeft/offsetWidth 等；fake div 带
 *   addEventListener 事件表（envStore.init 挂监听、编辑驱动据此触发——见 perfLabEdit）。
 * cont 全图 css 宽 = 窗口宽/widthRatio，使 wf/wc = widthRatio，
 * getViewRectSideLengths 得"视口区域逻辑边长"——与生产的缩放语义一致。
 * 返回 fire() 用于触发 fake div 上注册的事件监听。
 */
export function applyViewEnv(view: ViewRectInRatio, frame: PerfFrame,
    geo: ReturnType<typeof blockGeometry>) {
    useCvsBlocksControlStore().blocksControl = [{
        idx: 0,
        widthRatio: geo.widthRatio, heightRatio: geo.heightRatio,
        leftRatio: view.left, topRatio: view.top,
        canvasWidth: geo.canvasWidth, canvasHeight: geo.canvasHeight,
        key: 1,
    }]
    const listeners = new Map<string, ((ev: unknown) => void)[]>()
    const makeFakeDiv = (w: number, h: number) => {
        const div = {
            clientWidth: w, clientHeight: h,
            offsetWidth: w, offsetHeight: h,
            scrollLeft: 0, scrollTop: 0,
            style: {} as Record<string, string>,
            addEventListener: (type: string, cb: (ev: unknown) => void) => {
                const arr = listeners.get(type) ?? []
                arr.push(cb)
                listeners.set(type, arr)
            },
            removeEventListener: () => { },
        }
        return div as unknown as HTMLDivElement
    }
    const cvsFrame = makeFakeDiv(frame.w, frame.h)
    const cvsCont = makeFakeDiv(frame.w / geo.widthRatio, frame.h / geo.heightRatio)
    useCvsFrameStore().initDoms(cvsFrame, cvsCont)
    return {
        /** 触发挂在 fake div 上的事件（envStore/scaler/pureClick 注册的监听） */
        fire(type: string, ev: unknown) {
            for (const cb of listeners.get(type) ?? [])
                cb(ev)
        },
    }
}

export interface PerfStepStat {
    label: string
    count: number
    total: number
    min: number
    max: number
    /** 缓存全冷的首帧耗时（mutate 场景为 undefined：每帧都 bust 缓存，无冷热之分） */
    coldMs?: number
}

export interface PerfCaseReport {
    name: string
    savePath: string
    canvasSize: [number, number]
    runs: number
    warmup: number
    /** 场景标签：全量 / 视口 */
    scenario: string
    /** 每次计时运行的整帧总耗时（ms） */
    totalMs: number[]
    /** 首帧（冷）整帧总耗时；mutate 场景为 undefined */
    coldTotalMs?: number
    steps: PerfStepStat[]
    /** 渲染抛错（首帧即失败，后续运行没有意义） */
    error?: string
}

/**
 * node 端渲染路径不碰 DOM（ctx 注入 + suppress），但存档加载/派生 store 的边角
 * （如 selectionStore 的全局键盘监听、万一触发的图标解析）会读 window/document——
 * 垫最小桩，不阻断。document 桩复用 tests/helpers 的 ensureDomStub。
 */
export function ensureNodeEnvStubs() {
    ensureDomStub()
    const g = globalThis as Record<string, unknown>
    if (typeof g.window === 'undefined') {
        g.window = {
            location: { origin: 'http://perf-lab' },
            navigator: { userAgent: 'perf-lab' },
            setTimeout: globalThis.setTimeout,
            clearTimeout: globalThis.clearTimeout,
        }
    }
    if (typeof g.MouseEvent === 'undefined') {
        //envStore 拖动 handler 用 instanceof MouseEvent 区分鼠标/触屏（perfLabEdit 驱动用）
        g.MouseEvent = class MouseEvent {
            readonly clientX: number
            readonly clientY: number
            readonly buttons: number
            readonly altKey = false
            readonly ctrlKey = false
            readonly shiftKey = false
            constructor(type: string, init?: { clientX?: number, clientY?: number, buttons?: number }) {
                void type
                this.clientX = init?.clientX ?? 0
                this.clientY = init?.clientY ?? 0
                this.buttons = init?.buttons ?? 0
            }
            preventDefault() { }
        }
    }
}

interface RunSlice {
    startIdx: number
    total: number
}
interface RunningStat {
    count: number
    total: number
    min: number
    max: number
}
function pushStat(stat: RunningStat, ms: number) {
    stat.count++
    stat.total += ms
    if (ms < stat.min) stat.min = ms
    if (ms > stat.max) stat.max = ms
}

/**
 * 跑一个存档文件的性能用例：先预热（派生缓存/memo 冷启动不计入），
 * 再计时运行 runs 次。recorder 在函数返回前注销（模块级单例，防跨用例串扰）。
 */
export async function runPerfCase(opts: {
    savePath: string
    name: string
    runs: number
    warmup: number
    /** 不提供 = 全图；提供 = 模拟放大到该视口 */
    view?: ViewRectInRatio
    frame?: PerfFrame
    /** 每次计时运行前 bust 缓存（模拟"编辑一次后整帧重渲染"） */
    mutate?: boolean
}): Promise<PerfCaseReport> {
    const { savePath, name, runs, warmup, view, mutate } = opts
    const frame = opts.frame ?? defaultPerfFrame
    const report: PerfCaseReport = {
        name, savePath, canvasSize: [0, 0], runs, warmup,
        scenario: view ? `视口(${view.left},${view.top})-(${view.right},${view.bottom})` : '全量',
        totalMs: [], steps: [],
    }
    const records: TimeSpanRecord[] = []
    const runSlices: RunSlice[] = []
    /** 本用例加载的沙箱标签样式（finally 中 dispose + 注销，防跨用例注册表串扰） */
    const loadedTagStyles: SandboxedTagStyle[] = []
    ensureNodeEnvStubs()
    //必须在 useMainCvsDispatcher() 首次实例化之前注册：store 创建时快照启用条件
    setTimeSpanRecorder(rec => records.push(rec))
    try {
        await registerLabCjkFont()
        const { createCanvas } = await import('@napi-rs/canvas')
        //node 无 OffscreenCanvas：垫 @napi-rs/canvas 最小实现（与三个样式 lab 同款），
        //使引用纹理的存档可渲染（patternStore 烘焙 tile 走 new OffscreenCanvas + getContext('2d')）
        if (typeof (globalThis as Record<string, unknown>).OffscreenCanvas !== 'function') {
            ;(globalThis as Record<string, unknown>).OffscreenCanvas = class {
                private readonly cvs
                constructor(readonly width: number, readonly height: number) {
                    this.cvs = createCanvas(width, height)
                }
                getContext(type: '2d') { return this.cvs.getContext(type) }
            }
        }
        createTestPinia()
        const saveStore = useSaveStore()
        saveStore.save = normalizeSave(JSON.parse(fs.readFileSync(savePath, 'utf8')))
        useConfigStore().readConfigFromSave()
        saveStore.ensureLinesOrdered()
        //PERF_LAB_TAGSTYLES（默认开）：存档带 tagStyles 条目时经本地 eval 会话真实
        //加载沙箱标签样式（真实 prelude/epilogue，与 tagStyleLab 同款），标签样式
        //的录制/回放开销进报告；onUpdate 置空——驱动自己控制渲染节奏，不触发
        //envStore 整帧重绘（node 无 DOM 渲染路径）
        const loadTagStyles = process.env.PERF_LAB_TAGSTYLES !== '0'
            && (saveStore.save?.tagStyles?.length ?? 0) > 0
        if (loadTagStyles) {
            for (const entry of saveStore.save!.tagStyles!) {
                const style = await createSandboxedTagStyle(entry.code, tagStyleRegistryKeyOf(entry.id), {
                    sessionFactory: localSessionFactory,
                    onUpdate: () => { /* 渲染节奏由驱动的预热/计时循环控制 */ }
                })
                loadedTagStyles.push(style)
            }
        }
        //无 block 时线路剔除（checkOmittableLine 依赖 blockTotalBoundary）会把
        //"坐标 < 1e10"的线全判为视野外省略——必须初始化 block（全量或视口）
        const { useEditorLocalConfigStore } = await import('aarc-core/app/localConfig/editorLocalConfig')
        const resolutionRatio = useEditorLocalConfigStore().cvsRenderResolutionRatio || 1
        const geo = blockGeometry(saveStore.cvsWidth, saveStore.cvsHeight, view ?? fullViewRect(), frame, resolutionRatio)
        applyViewEnv(view ?? fullViewRect(), frame, geo)
        const canvas = createCanvas(geo.canvasWidth, geo.canvasHeight)
        report.canvasSize = [geo.canvasWidth, geo.canvasHeight]
        const cvsCtx = new CvsContext(
            new CvsBlock(geo.scale, geo.x, geo.y,
                canvas.getContext('2d') as unknown as CanvasRenderingContext2D))
        const dispatcher = useMainCvsDispatcher()
        //mutate 微移的点：取中间某个 sta 点，位置变动 bust 签名但画面语义不变
        const mutatePt = mutate ? saveStore.save?.points[Math.floor((saveStore.save.points.length || 1) / 2)] : undefined
        let mutateRound = 0
        const renderOnce = () => {
            if (mutate && mutatePt) {
                mutateRound++
                //pos 换引用（响应式失效 + 签名逐位比对失配），1 单位位移不改变任何测试语义
                mutatePt.pos = [mutatePt.pos[0] + 1, mutatePt.pos[1]]
            }
            runSlices.push({ startIdx: records.length, total: 0 })
            const t0 = Date.now()
            dispatcher.renderMainCvs({
                //undefined = 生产普通全帧重渲染口径：站名/标签命中矩形全量登记，
                //站名 fob 糊弄块才拿得到上一帧包围盒（传 [] 会让糊弄永远落空）
                movedStaNames: undefined,
                suppressRenderedCallback: true,
                ctx: cvsCtx,
            })
            runSlices[runSlices.length - 1].total = Date.now() - t0
        }
        //沙箱标签样式预热：每轮渲染积累录制请求（未命中当帧 defer 兜底），
        //等 microtask 合帧 invoke 到达后经 recVersion 使下一帧重录命中——
        //额外 3 轮计入 warmup 切片（冷首帧列仍是"录制未到达"口径），
        //计时切片跑到的才是"录制命中回放"的编辑器稳态口径
        const tagStylePrewarmRounds = loadedTagStyles.length > 0 ? 3 : 0
        for (let i = 0; i < warmup + tagStylePrewarmRounds; i++) {
            renderOnce()
            if (i < tagStylePrewarmRounds) {
                await new Promise(r => setTimeout(r, 0))
                await new Promise(r => setTimeout(r, 0))
            }
        }
        for (let i = 0; i < runs; i++)
            renderOnce()
    } catch (e) {
        report.error = e instanceof Error ? e.message : String(e)
        return report
    } finally {
        setTimeSpanRecorder(undefined)
        for (const s of loadedTagStyles) {
            s.dispose()
            unregisterTagStyle(s.id)
        }
        loadedTagStyles.length = 0
    }
    //聚合：计时运行（末 runs 个 slice）为稳态；首帧（slice 0）为冷启动
    const collectStats = (from: number, to: number) => {
        const stats = new Map<string, RunningStat>()
        for (let i = from; i < to && i < runSlices.length; i++) {
            const end = i + 1 < runSlices.length ? runSlices[i + 1].startIdx : records.length
            for (const rec of records.slice(runSlices[i].startIdx, end)) {
                let stat = stats.get(rec.label)
                if (!stat) {
                    stat = { count: 0, total: 0, min: Infinity, max: 0 }
                    stats.set(rec.label, stat)
                }
                pushStat(stat, rec.ms)
            }
        }
        return stats
    }
    const hotFrom = Math.max(0, runSlices.length - runs)
    const hotStats = collectStats(hotFrom, runSlices.length)
    report.steps = [...hotStats.entries()].map(([label, s]) => ({
        label, count: s.count, total: s.total, min: s.min, max: s.max,
    }))
    report.totalMs = runSlices.slice(hotFrom).map(r => r.total)
    if (!mutate && runSlices.length > 0) {
        report.coldTotalMs = runSlices[0].total
        const coldStats = collectStats(0, 1)
        for (const step of report.steps)
            step.coldMs = coldStats.get(step.label)?.total
    }
    return report
}

/** 控制台表格输出（vitest silent:'passed-only' 会吞 console.log，须走 process.stdout） */
export function formatPerfReport(report: PerfCaseReport): string {
    const lines: string[] = []
    const out = (s: string) => lines.push(s)
    if (report.error) {
        out(`[perf] ${report.name}［${report.scenario}］：渲染失败——${report.error}`)
        return lines.join('\n') + '\n'
    }
    const avgOf = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1)
    const totals = report.totalMs
    out(`[perf] ${report.name}［${report.scenario}］（画布 ${report.canvasSize[0]}×${report.canvasSize[1]}，预热 ${report.warmup} + 计时 ${report.runs} 次）`)
    out(`[perf]   整帧总计：avg ${avgOf(totals).toFixed(1)}ms  min ${Math.min(...totals)}ms  max ${Math.max(...totals)}ms`
        + (report.coldTotalMs !== undefined
            ? `  ｜ 冷启动首帧 ${report.coldTotalMs}ms（${(report.coldTotalMs / avgOf(totals)).toFixed(1)}×）`
            : '  ｜ 每帧前 bust 缓存（编辑后重渲染口径）'))
    out(`[perf]   分步（冷首帧 / avg / min / max，ms）：`)
    for (const s of report.steps) {
        out(`[perf]     ${s.label.padEnd(12)}`
            + (s.coldMs !== undefined ? String(s.coldMs).padStart(6) : '     —')
            + ` | avg ${(s.total / s.count).toFixed(1).padStart(8)}`
            + `  min ${String(s.min).padStart(6)}  max ${String(s.max).padStart(6)}  (×${s.count})`)
    }
    //分步合计与整帧总计的差值 = 未插 tic/toc 的部分（帧准备/水印/工具锚点/收尾等）
    const stepAvgSum = report.steps.reduce((a, s) => a + s.total / s.count, 0)
    out(`[perf]     （未插桩部分） avg ${(avgOf(totals) - stepAvgSum).toFixed(1)}ms`
        + `  ≈ 整帧总计 - 分步合计，含帧准备/水印/工具锚点等未插 tic/toc 的开销`)
    return lines.join('\n') + '\n'
}
