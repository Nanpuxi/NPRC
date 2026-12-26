// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { registerFakeCanvas } from '../helpers/domStub'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useUndoStore } from 'aarc-core/models/stores/utils/undoStore'
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { useActiveCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/activeCvsDispatcher'
import { setTimeSpanRecorder, TimeSpanRecord } from 'aarc-core/utils/timeUtils/timeSpanClock'
import { timestampMS } from 'aarc-core/utils/timeUtils/timestamp'
import { registerLabCjkFont } from './labCjkFont'
import {
    ViewRectInRatio, PerfFrame, fullViewRect, defaultPerfFrame,
    blockGeometry, applyViewEnv, ensureNodeEnvStubs,
} from './perfLabDriver'

/**
 * 编辑场景驱动（perfLab 工作流改进 ①，2026-11）：
 * 不经"原地改 pos"模拟，而是驱动**真实编辑管线**——fake div 事件表触发
 * envStore.init 注册的 mousedown/mousemove/mouseup 监听，走完整路径：
 * moveStartHandler（命中/菜单/延长按钮判断）→ movingHandler（原位 pos + snap +
 * coordRound + selectionStore 拖动同步）→ 每 move 后 active 画布（renderActiveCvs
 * 注入 ctx，生产语义：拖动中实时反馈走 active 层）→ moveEndHandler（tryMergePt +
 * updateClustersBecauseOf + draggingCommit + 非 suppress 主渲染 → undo push +
 * collab 捕获钩子）。
 * 与浏览器唯一差异：无 GPU 栅格（napi-rs canvas）、无 Vue dev 开销、图标/沙箱
 * 资源不加载（沿用 perfLabDriver 的口径）——这次实践中"模拟编辑 ≠ 真实编辑"
 * 的教训由本驱动消除。
 *
 * 两个场景共用同一套环境装配（setupEditEnv）：
 * - runEditCase：选中已有 sta 点拖动（move）；
 * - runExtendCase：点线路端点的延长按钮、插点并拖放到新位置（extend）。
 * 两者 up 段都含一次非 suppress 主渲染，renderSteps 记录其 tic/toc 分步，
 * 可直接对比"移动点 vs 延长线路"的重绘成本构成差异。
 */

export interface EditCaseReport {
    name: string
    savePath: string
    canvasSize: [number, number]
    drags: number
    warmup: number
    scenario: string
    /** 拖动失败信息（未进入 movingPoint 等） */
    error?: string
    /** 各段耗时（ms）：mousedown / move(每move帧) / active画布 / up(含主渲染+undo push) / undoPush参考 */
    segs: { label: string, count: number, total: number, min: number, max: number }[]
    /** 主渲染帧（up 触发）的 tic/toc 聚合，与 perfLab 主表同口径 */
    renderSteps: TimeSpanRecord[][]
}

function pushSeg(segs: EditCaseReport['segs'], label: string, ms: number) {
    let s = segs.find(x => x.label === label)
    if (!s) {
        s = { label, count: 0, total: 0, min: Infinity, max: 0 }
        segs.push(s)
    }
    s.count++
    s.total += ms
    if (ms < s.min) s.min = ms
    if (ms > s.max) s.max = ms
}

/** 编辑场景共用装配：冷渲染（登记命中矩形/初始化 undo 基线/预热派生缓存）后的全套句柄 */
interface EditEnv {
    saveStore: ReturnType<typeof useSaveStore>
    envStore: ReturnType<typeof useEnvStore>
    dispatcher: ReturnType<typeof useMainCvsDispatcher>
    activeDispatcher: ReturnType<typeof useActiveCvsDispatcher>
    activeCtx: CvsContext
    /** fake div 事件触发（envStore.init 注册的监听） */
    dom: ReturnType<typeof applyViewEnv>
    /** 逻辑坐标 → client 坐标（生产 translateToClient 同一函数） */
    toClient: (pos: [number, number]) => [number, number]
    mkEv: (clientCoord: [number, number]) => unknown
    renderRecords: TimeSpanRecord[]
    upSlices: { startIdx: number }[]
    canvasSize: [number, number]
}

async function setupEditEnv(opts: {
    savePath: string
    view?: ViewRectInRatio
    frame?: PerfFrame
    dpr?: number
}): Promise<EditEnv> {
    const { savePath, view, dpr } = opts
    const frame = opts.frame ?? defaultPerfFrame
    const renderRecords: TimeSpanRecord[] = []
    const upSlices: { startIdx: number }[] = []
    ensureNodeEnvStubs()
    setTimeSpanRecorder(rec => renderRecords.push(rec))
    await registerLabCjkFont()
    const { createCanvas } = await import('@napi-rs/canvas')
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = normalizeSave(JSON.parse(fs.readFileSync(savePath, 'utf8')))
    const configStore = useConfigStore()
    configStore.readConfigFromSave()
    saveStore.ensureLinesOrdered()
    const { useEditorLocalConfigStore } = await import('aarc-core/app/localConfig/editorLocalConfig')
    const resolutionRatio = (useEditorLocalConfigStore().cvsRenderResolutionRatio || 1) * (dpr ?? 1)
    const geo = blockGeometry(saveStore.cvsWidth, saveStore.cvsHeight, view ?? fullViewRect(), frame, resolutionRatio)
    const dom = applyViewEnv(view ?? fullViewRect(), frame, geo)
    const canvas = createCanvas(geo.canvasWidth, geo.canvasHeight)
    const mkCtx = () => new CvsContext(
        new CvsBlock(geo.scale, geo.x, geo.y,
            canvas.getContext('2d') as unknown as CanvasRenderingContext2D))
    const mainCtx2d = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
    const mainCtx = mkCtx()
    const activeCanvas = createCanvas(geo.canvasWidth, geo.canvasHeight)
    const activeCtx2d = activeCanvas.getContext('2d') as unknown as CanvasRenderingContext2D
    const activeCtx = new CvsContext(
        new CvsBlock(geo.scale, geo.x, geo.y, activeCtx2d))
    //经 document.getElementById 取画布的生产路径（envStore.rerender 的无 ctx 渲染）
    //注册 fake canvas：main0/active0 与 useCvs 的 canvasId 约定一致
    registerFakeCanvas('main0', mainCtx2d)
    registerFakeCanvas('active0', activeCtx2d)
    const dispatcher = useMainCvsDispatcher()
    const activeDispatcher = useActiveCvsDispatcher()
    const envStore = useEnvStore()
    envStore.init()  //initScaler + listenPureClick + 事件监听挂到 fake div
    //冷渲染：登记站名/标签命中矩形、建立 undo 基线、预热派生缓存
    dispatcher.renderMainCvs({
        //undefined = 生产普通全帧重渲染口径（矩形全量登记，站名 fob 可命中）
        movedStaNames: undefined,
        suppressRenderedCallback: false,
        ctx: mainCtx,
    })
    //client 坐标换算走生产同一函数（fake div offsetWidth/scrollLeft）
    const frameStore = useCvsFrameStore()
    const toClient = (pos: [number, number]) => {
        const c = frameStore.translateToClient(pos)
        if (!c)
            throw new Error('translateToClient 返回空（fake div 尺寸未生效？）')
        return c
    }
    const mkEv = (clientCoord: [number, number]) =>
        new (globalThis as any).MouseEvent('mouse', { clientX: clientCoord[0], clientY: clientCoord[1], buttons: 1 })
    return { saveStore, envStore, dispatcher, activeDispatcher, activeCtx,
        dom, toClient, mkEv, renderRecords, upSlices,
        canvasSize: [geo.canvasWidth, geo.canvasHeight] }
}

/** 视口中心（选目标点用） */
function viewCenter(saveStore: ReturnType<typeof useSaveStore>, view?: ViewRectInRatio): [number, number] {
    return [
        saveStore.cvsWidth * ((view?.left ?? 0) + (view?.right ?? 1)) / 2,
        saveStore.cvsHeight * ((view?.top ?? 0) + (view?.bottom ?? 1)) / 2,
    ]
}

/**
 * 跑一个存档的真实拖动场景：冷渲染 → 预热拖动 → 计时拖动 drags 次
 * （每次 = down + 3 move + up + undo 参考测量）。
 * 拖动选"画布中部、非线路端点"的 sta 点（避开延长按钮与边缘吸附），
 * 每次拖动走小往返 delta，保证轮次间状态可重复。
 */
export async function runEditCase(opts: {
    savePath: string
    name: string
    drags: number
    warmup: number
    view?: ViewRectInRatio
    frame?: PerfFrame
    /** 模拟高分屏：画布像素额外倍率（1=默认） */
    dpr?: number
}): Promise<EditCaseReport> {
    const { savePath, name, drags, warmup, view } = opts
    const report: EditCaseReport = {
        name, savePath, canvasSize: [0, 0], drags, warmup,
        scenario: view ? `视口(${view.left},${view.top})-(${view.right},${view.bottom})` : '全量',
        segs: [], renderSteps: [],
    }
    let env: EditEnv | undefined
    try {
        env = await setupEditEnv(opts)
        const { saveStore, envStore, activeDispatcher, activeCtx, dom, toClient, mkEv } = env
        //选点：视口中心附近的 sta 点，且非任何线路的首/末端点（避开延长按钮）
        const save = saveStore.save!
        const [cx, cy] = viewCenter(saveStore, view)
        const isLineEnd = (ptId: number) => save.lines.some(l =>
            l.pts.length > 0 && (l.pts[0] === ptId || l.pts[l.pts.length - 1] === ptId))
        const candidates = save.points
            //选点约束：sta 点、非线路端点（避开延长按钮）、无站名或站名有偏移
            //（onStaName 优先于 onPt：down 在 pos 处时，站名在别处的点会正确落入 body 分支；
            // nameP 零偏移且有站名的点 down 在 pos 会被判为抓站名，跳过）
            .filter(p => p.sta === 1 && !isLineEnd(p.id) && (!p.name || (p.nameP && (p.nameP[0] || p.nameP[1]))))
            .map(p => ({ p, d: (p.pos[0] - cx) ** 2 + (p.pos[1] - cy) ** 2 }))
            .sort((a, b) => a.d - b.d)
        const target = candidates[0]?.p
        if (!target) {
            report.error = '找不到可用的拖动目标点（视口内无非端点 sta 点）'
            return report
        }
        envStore.activePt = target as never
        const { renderRecords, upSlices } = env
        /** 一次完整拖动：down → 3 move（各跟一次 active 画布）→ up（主渲染+undo push） */
        const dragOnce = (dx: number, dy: number) => {
            const startClient = toClient([target.pos[0], target.pos[1]])
            let t0 = timestampMS()
            dom.fire('mousedown', mkEv(startClient))
            pushSeg(report.segs, 'mousedown', timestampMS() - t0)
            if (!envStore.movingPoint && !report.error) {
                report.error = `down 未进入拖动状态（命中测试未命中目标点 id=${target.id}，`
                    + `可能 nameP 零偏移撞站名判定或点不在存档中）——该存档此场景不可用`
                return
            }
            for (let i = 1; i <= 3; i++) {
                const c = toClient([target.pos[0] + dx * i / 3, target.pos[1] + dy * i / 3])
                t0 = timestampMS()
                dom.fire('mousemove', mkEv(c))
                pushSeg(report.segs, 'move', timestampMS() - t0)
                t0 = timestampMS()
                activeDispatcher.renderActiveCvs(activeCtx)
                pushSeg(report.segs, 'active画布', timestampMS() - t0)
            }
            const before = renderRecords.length
            t0 = timestampMS()
            dom.fire('mouseup', mkEv(startClient))
            pushSeg(report.segs, 'up(含主渲染)', timestampMS() - t0)
            upSlices.push({ startIdx: before })
            //undo push 独立参考测量（渲染 tic 外的帧成本；重复 push 仅污染测试栈）
            t0 = timestampMS()
            useUndoStore().push(saveStore.save!)
            pushSeg(report.segs, 'undoPush参考', timestampMS() - t0)
            //拖回原位，保证轮次间状态可重复
            target.pos = [target.pos[0] - dx, target.pos[1] - dy]
        }
        for (let i = 0; i < warmup && !report.error; i++)
            dragOnce(6, 4)
        for (let i = 0; i < drags && !report.error; i++)
            dragOnce(6, 4)
        report.canvasSize = env.canvasSize
    } catch (e) {
        report.error = e instanceof Error ? e.message : String(e)
        return report
    } finally {
        setTimeSpanRecorder(undefined)
    }
    if (!env)
        return report
    //主渲染帧记录切片（每次 up 一段）
    for (let i = 0; i < env.upSlices.length; i++) {
        const ups = env.upSlices
        const end = i + 1 < ups.length ? ups[i + 1].startIdx : env.renderRecords.length
        report.renderSteps.push(env.renderRecords.slice(ups[i].startIdx, end))
    }
    return report
}

/**
 * 跑一个存档的"延长线路"场景：选一条长线路的端点 → active 画布渲染出延长按钮
 * （生产语义，refreshLineExtend 在 renderActiveCvs 内）→ down 在按钮上
 * （envStore 走 insertNewPtToLine 插点 + movingPoint）→ 3 move + active 画布
 * → up（updateClustersBecauseOf + tryMergePt + draggingCommit + 主渲染）→
 * undo 参考测量 → 摘除新点还原线长，保证各轮口径一致。
 * 与 runEditCase 唯一差异就是 up 帧前 save 结构变化（line.pts 插点 +
 * points 新增），用于对比"移动点 vs 延长线路"的重绘成本构成。
 */
export async function runExtendCase(opts: {
    savePath: string
    name: string
    drags: number
    warmup: number
    view?: ViewRectInRatio
    frame?: PerfFrame
    dpr?: number
}): Promise<EditCaseReport> {
    const { savePath, name, drags, warmup, view } = opts
    const report: EditCaseReport = {
        name, savePath, canvasSize: [0, 0], drags, warmup,
        scenario: (view ? `视口(${view.left},${view.top})-(${view.right},${view.bottom})` : '全量') + '·延长',
        segs: [], renderSteps: [],
    }
    let env: EditEnv | undefined
    try {
        env = await setupEditEnv(opts)
        const { saveStore, envStore, activeDispatcher, activeCtx, dom, toClient, mkEv } = env
        const save = saveStore.save!
        const [cx, cy] = viewCenter(saveStore, view)
        //目标：sta 点、是某条 >=2 点线的首/末端点（非环），优先所属线最长的
        //（线越长，各轮插点引起的线级重算占比越接近真实大线操作）
        const endLinesOf = (ptId: number) => save.lines.filter(l =>
            l.pts.length >= 2 && (l.pts[0] === ptId || l.pts[l.pts.length - 1] === ptId)
            && !(l.pts[0] === ptId && l.pts[l.pts.length - 1] === ptId))
        const candidates = save.points
            .filter(p => p.sta === 1 && endLinesOf(p.id).length > 0)
            .map(p => ({ p, d: (p.pos[0] - cx) ** 2 + (p.pos[1] - cy) ** 2,
                len: Math.max(...endLinesOf(p.id).map(l => l.pts.length)) }))
            .sort((a, b) => b.len - a.len || a.d - b.d)
        const target = candidates[0]?.p
        const line = target && endLinesOf(target.id).sort((a, b) => b.pts.length - a.pts.length)[0]
        if (!target || !line) {
            report.error = '找不到可用的延长目标点（视口内无线路端点 sta 点）'
            return report
        }
        const at: 'head' | 'tail' = line.pts[line.pts.length - 1] === target.id ? 'tail' : 'head'
        const { useLineExtendStore } = await import('aarc-core/models/stores/saveDerived/saveDerivedDerived/lineExtendStore')
        const { renderRecords, upSlices } = env
        /** 一次完整延长：active 渲染刷按钮 → down 按钮（插点）→ 3 move → up（主渲染）→ 还原线长 */
        const extendOnce = (dx: number, dy: number) => {
            envStore.activePt = target as never
            activeDispatcher.renderActiveCvs(activeCtx)
            let btn: { btnPos: [number, number] } | undefined
            useLineExtendStore().enumerateLineExtendBtns(ex => {
                if (ex.lineId === line.id && ex.at === at) {
                    btn = ex
                    return true
                }
            })
            if (!btn) {
                report.error = `active 渲染后未找到 line=${line.id} at=${at} 的延长按钮`
                return
            }
            const btnClient = toClient(btn.btnPos)
            let t0 = timestampMS()
            dom.fire('mousedown', mkEv(btnClient))
            pushSeg(report.segs, 'mousedown', timestampMS() - t0)
            //envStore.activePt 的暴露类型为 never（见 runEditCase 的 as never 赋值），读侧显式断言
            const newPt = envStore.activePt as unknown as { id: number, pos: [number, number] } | undefined
            if (!envStore.movingPoint || !newPt || newPt.id === target.id) {
                report.error = `down 在延长按钮上未进入插点拖动（line=${line.id} at=${at}）`
                return
            }
            for (let i = 1; i <= 3; i++) {
                const c = toClient([newPt.pos[0] + dx * i / 3, newPt.pos[1] + dy * i / 3])
                t0 = timestampMS()
                dom.fire('mousemove', mkEv(c))
                pushSeg(report.segs, 'move', timestampMS() - t0)
                t0 = timestampMS()
                activeDispatcher.renderActiveCvs(activeCtx)
                pushSeg(report.segs, 'active画布', timestampMS() - t0)
            }
            const before = renderRecords.length
            t0 = timestampMS()
            dom.fire('mouseup', mkEv(btnClient))
            pushSeg(report.segs, 'up(含主渲染)', timestampMS() - t0)
            upSlices.push({ startIdx: before })
            t0 = timestampMS()
            useUndoStore().push(saveStore.save!)
            pushSeg(report.segs, 'undoPush参考', timestampMS() - t0)
            //摘除新点还原线长，保证各轮口径一致（新点留在 points 中，
            //points 签名逐位比对本来就因长度变化而失配，不影响口径）
            if (at === 'tail')
                line.pts.pop()
            else
                line.pts.shift()
        }
        for (let i = 0; i < warmup && !report.error; i++)
            extendOnce(6, 4)
        for (let i = 0; i < drags && !report.error; i++)
            extendOnce(6, 4)
        report.canvasSize = env.canvasSize
    } catch (e) {
        report.error = e instanceof Error ? e.message : String(e)
        return report
    } finally {
        setTimeSpanRecorder(undefined)
    }
    if (!env)
        return report
    for (let i = 0; i < env.upSlices.length; i++) {
        const ups = env.upSlices
        const end = i + 1 < ups.length ? ups[i + 1].startIdx : env.renderRecords.length
        report.renderSteps.push(env.renderRecords.slice(ups[i].startIdx, end))
    }
    return report
}

/** 控制台表格输出（vitest silent 会吞 console，走 process.stdout） */
export function formatEditReport(report: EditCaseReport): string {
    const lines: string[] = []
    const out = (s: string) => lines.push(s)
    if (report.error) {
        out(`[perf-edit] ${report.name}［${report.scenario}］：失败——${report.error}`)
        return lines.join('\n') + '\n'
    }
    out(`[perf-edit] ${report.name}［${report.scenario}］（画布 ${report.canvasSize[0]}×${report.canvasSize[1]}，预热 ${report.warmup} + 计时 ${report.drags} 次）`)
    out(`[perf-edit]   各段（avg / min / max，ms）：`)
    for (const s of report.segs) {
        out(`[perf-edit]     ${s.label.padEnd(14)} avg ${(s.total / s.count).toFixed(1).padStart(8)}`
            + `  min ${String(Math.round(s.min)).padStart(6)}  max ${String(Math.round(s.max)).padStart(6)}  (×${s.count})`)
    }
    const dragTotal = report.segs.reduce((a, s) => a + s.total / s.count, 0)
    out(`[perf-edit]     （段均值合计 ${dragTotal.toFixed(1)}ms ≈ 一次完整操作的帧成本）`)
    //up 帧分步：仅统计计时轮（跳过预热），与 perfLab 主表同口径
    const timedSlices = report.renderSteps.slice(report.warmup)
    if (timedSlices.length) {
        const agg = new Map<string, { total: number, min: number, max: number, count: number }>()
        for (const slice of timedSlices) {
            for (const r of slice) {
                let a = agg.get(r.label)
                if (!a) {
                    a = { total: 0, min: Infinity, max: 0, count: 0 }
                    agg.set(r.label, a)
                }
                a.total += r.ms
                a.count++
                if (r.ms < a.min) a.min = r.ms
                if (r.ms > a.max) a.max = r.ms
            }
        }
        out(`[perf-edit]   up 帧分步（计时轮 avg / min / max，ms）：`)
        for (const [label, a] of agg) {
            out(`[perf-edit]     ${label.padEnd(16)} avg ${(a.total / a.count).toFixed(1).padStart(8)}`
                + `  min ${String(Math.round(a.min)).padStart(6)}  max ${String(Math.round(a.max)).padStart(6)}  (×${a.count})`)
        }
    }
    return lines.join('\n') + '\n'
}
