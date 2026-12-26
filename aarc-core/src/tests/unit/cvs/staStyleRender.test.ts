// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { ControlPointSta, ControlPoint, ControlPointDir, ControlPointLinkType, ControlPointRunningDir, LineType } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { usePointCvsWorker, getStaColorFromSpanSide, getStaDownplayedFromSpanSide } from 'aarc-core/models/cvs/workers/pointCvsWorker'
import { useClusterCvsWorker, createClusterPaintResolver } from 'aarc-core/models/cvs/workers/clusterCvsWorker'
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore'
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig'
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore'
import { playStaInstructions, replayStaInstructions, StaCanvasExecutor, StaCanvasRecorder } from 'aarc-core/models/cvs/staStyle/adapters'
import { clearStaImageCache, setStaImageLoader } from 'aarc-core/models/cvs/staStyle/imgCache'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { getStaPalette } from 'aarc-core/models/cvs/staStyle/collect'
import { StaClusterInfo, StaClusterLayeredCanvas, StaPaintResolver, StaPointInfo, StaRenderFrameContext, StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createTimeSlice, createEmptySave } from '../../helpers/saveFactory'
import { useColorProcStore } from 'aarc-core/models/stores/utils/colorProcStore'

/**
 * 车站绘制路径特征测试（docs/diy-sta-style/changelog.md 第 6 节步骤 6 的护栏）：
 * 断言 worker → 样式 → CvsContext 的调用序列与参数，锁定拆分前的像素级行为
 * （十字双层 repetitions、active 倍率、#999/#000、三层宽度公式、alpha 0.7、#ccc、ill 兜底）。
 */

type LogEntry =
    | { kind: 'prop', name: string, value: unknown }
    | { kind: 'call', name: string, args: unknown[] }

function createCtxRecorder(){
    const log: LogEntry[] = []
    const props: Record<string, unknown> = {}
    const ctx = {
        beginPath(){ log.push({ kind: 'call', name: 'beginPath', args: [] }) },
        closePath(){ log.push({ kind: 'call', name: 'closePath', args: [] }) },
        stroke(){ log.push({ kind: 'call', name: 'stroke', args: [] }) },
        fill(){ log.push({ kind: 'call', name: 'fill', args: [] }) },
        save(){ log.push({ kind: 'call', name: 'save', args: [] }) },
        restore(){ log.push({ kind: 'call', name: 'restore', args: [] }) },
        moveTo(x: number, y: number){ log.push({ kind: 'call', name: 'moveTo', args: [x, y] }) },
        lineTo(x: number, y: number){ log.push({ kind: 'call', name: 'lineTo', args: [x, y] }) },
        arc(x: number, y: number, r: number, s: number, e: number, ccw?: boolean){
            log.push({ kind: 'call', name: 'arc', args: [x, y, r, s, e, ccw] })
        },
        quadraticCurveTo(cpx: number, cpy: number, x: number, y: number){
            log.push({ kind: 'call', name: 'quadraticCurveTo', args: [cpx, cpy, x, y] })
        },
        bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number){
            log.push({ kind: 'call', name: 'bezierCurveTo', args: [cp1x, cp1y, cp2x, cp2y, x, y] })
        },
        arcTo(x1: number, y1: number, x2: number, y2: number, r: number){
            log.push({ kind: 'call', name: 'arcTo', args: [x1, y1, x2, y2, r] })
        },
        ellipse(x: number, y: number, rx: number, ry: number, rot: number, s: number, e: number, ccw?: boolean){
            log.push({ kind: 'call', name: 'ellipse', args: [x, y, rx, ry, rot, s, e, ccw] })
        },
        roundRect(x: number, y: number, w: number, h: number, radii: number | [number, number, number, number]){
            log.push({ kind: 'call', name: 'roundRect', args: [x, y, w, h, radii] })
        },
        strokeRect(x: number, y: number, w: number, h: number){
            log.push({ kind: 'call', name: 'strokeRect', args: [x, y, w, h] })
        },
        fillRect(x: number, y: number, w: number, h: number){
            log.push({ kind: 'call', name: 'fillRect', args: [x, y, w, h] })
        },
        setLineDash(segments: number[]){
            log.push({ kind: 'call', name: 'setLineDash', args: [segments] })
        },
        fillText(text: string, x: number, y: number){
            log.push({ kind: 'call', name: 'fillText', args: [text, x, y] })
        },
        strokeText(text: string, x: number, y: number){
            log.push({ kind: 'call', name: 'strokeText', args: [text, x, y] })
        }
    } as Record<string, unknown>
    for(const p of ['lineJoin', 'lineCap', 'lineWidth', 'strokeStyle', 'fillStyle', 'globalAlpha', 'font', 'textAlign', 'textBaseline']){
        Object.defineProperty(ctx, p, {
            get(){ return props[p] },
            set(v: unknown){ props[p] = v; log.push({ kind: 'prop', name: p, value: v }) }
        })
    }
    return { log, ctx: ctx as unknown as CvsContext }
}
const P = (name: string, value: unknown): LogEntry => ({ kind: 'prop', name, value })
const C = (name: string, ...args: unknown[]): LogEntry => ({ kind: 'call', name, args })
const fullCircle = [0, 2*Math.PI]
/** 约束 4：回放路径（团级多槽）整体包裹在 ctx.save/restore 内；点级内置 default 路径免除隔离（逐行移植自无隔离的旧直画代码） */
const wrapped = (entries: LogEntry[]): LogEntry[] => [C('save'), ...entries, C('restore')]

function setup(save: ReturnType<typeof createEmptySave>){
    useSaveStore().save = save
}

function makePt(id: number, x: number, y: number): ControlPoint{
    return { ...createPoint(id), pos: [x, y] }
}

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
})

describe('staStyle 拆分 - 点级绘制', () => {
    const cs = () => useConfigStore()

    it('普通点（非 free、vertical）画双层十字：背景宽层 + #999 实体层', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.plain
        setup(createEmptySave({ points: [pt] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true })

        const arm = cs().config.ptBareSize
        const w = cs().config.ptBareLineWidth
        const cross = [C('moveTo', 100-arm, 100), C('lineTo', 100+arm, 100), C('moveTo', 100, 100-arm), C('lineTo', 100, 100+arm)]
        expect(log).toEqual([
            P('lineCap', 'round'),
            C('beginPath'), ...cross,
            P('lineWidth', w*2), P('strokeStyle', cs().config.bgColor), C('stroke'),
            C('beginPath'), ...cross,
            P('lineWidth', w), P('strokeStyle', '#999'), C('stroke')
        ])
    })

    it('active 点：臂长 ×2.2、线宽 ×1.6、实体层 #000', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.plain
        setup(createEmptySave({ points: [pt] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true, active: true })

        const arm = cs().config.ptBareSize * 2.2
        const w = cs().config.ptBareLineWidth * 1.6
        const cross = [C('moveTo', 100-arm, 100), C('lineTo', 100+arm, 100), C('moveTo', 100, 100-arm), C('lineTo', 100, 100+arm)]
        expect(log).toEqual([
            P('lineCap', 'round'),
            C('beginPath'), ...cross,
            P('lineWidth', w*2), P('strokeStyle', cs().config.bgColor), C('stroke'),
            C('beginPath'), ...cross,
            P('lineWidth', w), P('strokeStyle', '#000'), C('stroke')
        ])
    })

    it('全锁定线路上的普通点不渲染', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.plain
        const line = createLine([pt.id], { locked: true })
        setup(createEmptySave({ points: [pt], lines: [line] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true })
        //样式未画任何内容；内置 default 路径无 save/restore 隔离，日志为空
        expect(log).toEqual([])
    })

    it('线路族单站圆圈：描边逐帧取 span 决议色，无背景垫圆', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.sta
        const main = createLine([pt.id], { color: '#ff0000' })
        const branch = createLine([pt.id], { parent: main.id, color: '#00ff00' })
        setup(createEmptySave({ points: [pt], lines: [main, branch] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true })

        const r = cs().config.ptStaSize
        const lw = cs().config.ptStaLineWidth
        expect(log).toEqual([
            P('strokeStyle', '#ff0000'),
            C('beginPath'),
            P('lineWidth', lw), P('fillStyle', cs().config.ptStaFillColor),
            C('arc', 100, 100, r, ...fullCircle, undefined),
            C('fill'), C('stroke')
        ])
    })

    it('非线路族共点站（单点换乘站）：换乘描边色描边 + 背景垫圆，随后主圆', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.sta
        const l1 = createLine([pt.id], { color: '#ff0000' })
        const l2 = createLine([pt.id], { color: '#00ff00' })
        setup(createEmptySave({ points: [pt], lines: [l1, l2] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true })

        const r = cs().config.ptStaSize
        const lw = cs().config.ptStaLineWidth
        expect(log).toEqual([
            P('strokeStyle', cs().config.ptStaExchangeLineColor),
            C('beginPath'),
            P('fillStyle', cs().config.bgColor),
            C('arc', 100, 100, r + lw, ...fullCircle, undefined),
            C('fill'),
            C('beginPath'),
            P('lineWidth', lw), P('fillStyle', cs().config.ptStaFillColor),
            C('arc', 100, 100, r, ...fullCircle, undefined),
            C('fill'), C('stroke')
        ])
    })

    it('运行方向顺向：在点中心绘制朝向 next 切线的尖三角形', () => {
        const points = [makePt(1, 0, 0), makePt(2, 100, 100), makePt(3, 100, 200)]
        points.forEach(p => { p.sta = ControlPointSta.sta })
        points[1].runningDirPerLine = { 1: ControlPointRunningDir.forward }
        setup(createEmptySave({
            points,
            lines: [createLine([1, 2, 3], { color: '#ff0000' })]
        }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, points[1], { noOmit: true })

        const r = cs().config.ptStaSize * 0.9
        expect(log.slice(-7)).toEqual([
            C('beginPath'), C('moveTo', 100, 100 + r),
            C('lineTo', 100 - r * 0.45, 100 - r * 0.65),
            C('lineTo', 100 + r * 0.45, 100 - r * 0.65),
            C('closePath'), P('fillStyle', '#ff0000'), C('fill')
        ])
    })

    it('运行方向逆向：线路起点用 next 切线的反方向绘制', () => {
        const points = [makePt(1, 0, 0), makePt(2, 100, 0)]
        points.forEach(p => { p.sta = ControlPointSta.sta })
        points[0].runningDirPerLine = { 1: ControlPointRunningDir.reverse }
        setup(createEmptySave({
            points,
            lines: [createLine([1, 2], { color: '#ff0000' })]
        }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, points[0], { noOmit: true })

        const r = cs().config.ptStaSize * 0.9
        expect(log.slice(-7)).toEqual([
            C('beginPath'), C('moveTo', -r, 0),
            C('lineTo', r * 0.65, -r * 0.45),
            C('lineTo', r * 0.65, r * 0.45),
            C('closePath'), P('fillStyle', '#ff0000'), C('fill')
        ])
    })

    it('plain 点的运行方向三角形使用 bgColor', () => {
        const points = [makePt(1, 0, 0), makePt(2, 100, 0)]
        points.forEach(p => { p.sta = ControlPointSta.plain })
        points[0].runningDirPerLine = { 1: ControlPointRunningDir.forward }
        setup(createEmptySave({
            points,
            lines: [createLine([1, 2], { color: '#ff0000' })]
        }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, points[0], { noOmit: true })

        expect(log).toContainEqual(P('fillStyle', cs().config.bgColor))
        expect(log.slice(-2)).toEqual([P('fillStyle', cs().config.bgColor), C('fill')])
    })

    it('同一点属于多条线路时，按各线路的方向与颜色分别绘制三角形', () => {
        const points = [makePt(1, 0, 100), makePt(2, 100, 100), makePt(3, 200, 100), makePt(4, 100, 200)]
        points.forEach(p => { p.sta = ControlPointSta.sta })
        const l1 = createLine([1, 2, 3], { color: '#ff0000' })
        const l2 = createLine([2, 4], { color: '#00ff00' })
        points[1].runningDirPerLine = {
            [l1.id]: ControlPointRunningDir.forward,
            [l2.id]: ControlPointRunningDir.forward
        }
        setup(createEmptySave({ points, lines: [l1, l2] }))
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, points[1], { noOmit: true })

        const r = cs().config.ptStaSize * 0.9
        const arrowTips = log.filter(e => e.kind === 'call' && e.name === 'moveTo')
        expect(arrowTips).toEqual([C('moveTo', 100 + r, 100), C('moveTo', 100, 100 + r)])
        expect(log.filter(e => e.kind === 'prop' && e.name === 'fillStyle').slice(-2)).toEqual([
            P('fillStyle', '#ff0000'), P('fillStyle', '#00ff00')
        ])
    })
})

describe('staStyle 拆分 - 团级绘制', () => {
    function twoStaClusterData(){
        const save = createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            lines: [ createLine([1, 2]) ]
        })
        setup(save)
        return useClusterCvsWorker().getClustersRenderingData()
    }

    it('运行方向三角形在 top 层绘制，避免被车站团填充与链接 core 遮挡（2026-10-31 四层协议）', () => {
        const points = [makePt(1, 0, 0), makePt(2, 10, 0)]
        points[0].runningDirPerLine = { 1: ControlPointRunningDir.forward }
        setup(createEmptySave({ points, lines: [createLine([1, 2], { color: '#ff0000' })] }))
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        const { log, ctx } = createCtxRecorder()
        worker.renderClusters(ctx, data, 'top')

        const r = useConfigStore().config.ptStaSize
        expect(log.slice(-8, -1)).toEqual([
            C('beginPath'), C('moveTo', r, 0),
            C('lineTo', -r * 0.65, r * 0.45),
            C('lineTo', -r * 0.65, -r * 0.45),
            C('closePath'), P('fillStyle', '#ff0000'), C('fill')
        ])
    })

    it('core 层不再含运行方向三角形（已移入 top 槽）', () => {
        const points = [makePt(1, 0, 0), makePt(2, 10, 0)]
        points[0].runningDirPerLine = { 1: ControlPointRunningDir.forward }
        setup(createEmptySave({ points, lines: [createLine([1, 2], { color: '#ff0000' })] }))
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        const { log, ctx } = createCtxRecorder()
        worker.renderClusters(ctx, data, 'core')
        //core 层不含箭头（线路色填充），三角形已移入 top 槽
        expect(log.filter(e => e.kind === 'prop' && e.name === 'fillStyle' && e.value === '#ff0000')).toEqual([])
    })

    it('carpet 层：宽度 (staSize+staLineWidth)*size*2，颜色 bg', () => {
        const data = twoStaClusterData()
        expect(data).toHaveLength(1)
        const coords = data[0].coords
        const { log, ctx } = createCtxRecorder()
        useClusterCvsWorker().renderClusters(ctx, data, 'carpet')

        const p = useConfigStore().config
        expect(log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                C('beginPath'),
                C('moveTo', coords[0][0], coords[0][1]),
                ...coords.slice(1).map(c => C('lineTo', c[0], c[1])),
                C('closePath'),
                P('lineWidth', (p.ptStaSize + p.ptStaLineWidth) * 2),
                P('strokeStyle', p.bgColor),
                C('stroke')
            ])
        ])
    })

    it('body 层宽度 ((staSize*2)+staLineWidth)*size、core 层 ((staSize*2)-staLineWidth)*size 且必填充', () => {
        const data = twoStaClusterData()
        const p = useConfigStore().config
        const pathOf = (coords: [number, number][]): LogEntry[] => [
            C('beginPath'),
            C('moveTo', coords[0][0], coords[0][1]),
            ...coords.slice(1).map(c => C('lineTo', c[0], c[1])),
            C('closePath')
        ]
        const bodyRec = createCtxRecorder()
        useClusterCvsWorker().renderClusters(bodyRec.ctx, data, 'body')
        expect(bodyRec.log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                ...pathOf(data[0].coords),
                P('lineWidth', (p.ptStaSize*2 + p.ptStaLineWidth)),
                P('strokeStyle', p.ptStaExchangeLineColor),
                C('stroke')
            ])
        ])
        const coreRec = createCtxRecorder()
        useClusterCvsWorker().renderClusters(coreRec.ctx, data, 'core')
        expect(coreRec.log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                ...pathOf(data[0].coords),
                P('lineWidth', (p.ptStaSize*2 - p.ptStaLineWidth)),
                P('strokeStyle', p.ptStaFillColor),
                C('stroke'),
                P('fillStyle', p.ptStaFillColor),
                C('fill')
            ])
        ])
    })

    it('透明模式：carpet 层 alpha 0.7 涂交换色后复原；body/core 层不画', () => {
        const data = twoStaClusterData()
        const p = useConfigStore().config
        const coords = data[0].coords
        const carpetRec = createCtxRecorder()
        useClusterCvsWorker().renderClusters(carpetRec.ctx, data, 'carpet', true)
        expect(carpetRec.log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                P('globalAlpha', 0.7),
                C('beginPath'),
                C('moveTo', coords[0][0], coords[0][1]),
                ...coords.slice(1).map(c => C('lineTo', c[0], c[1])),
                C('closePath'),
                P('lineWidth', (p.ptStaSize + p.ptStaLineWidth) * 2),
                P('strokeStyle', p.ptStaExchangeLineColor),
                C('stroke'),
                P('globalAlpha', 1)
            ])
        ])
        const bodyRec = createCtxRecorder()
        useClusterCvsWorker().renderClusters(bodyRec.ctx, data, 'body', true)
        expect(bodyRec.log).toEqual([ P('lineJoin', 'round'), P('lineCap', 'round') ])
    })

    it('退化团（ill）以半径 = 层宽/2 的圆点兜底', () => {
        // 两个重合点构成的团 → 多边形退化（走真实管线，录制缓存只认 polysCache 成员）
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 0, 0) ],
            lines: [ createLine([1, 2]) ]
        }))
        const data = useClusterCvsWorker().getClustersRenderingData()
        expect(data).toHaveLength(1)
        expect(data[0].ill).toBe(true)
        const p = useConfigStore().config
        const { log, ctx } = createCtxRecorder()
        useClusterCvsWorker().renderClusters(ctx, data, 'carpet')
        const w = (p.ptStaSize + p.ptStaLineWidth) * 2
        expect(log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                C('beginPath'),
                C('arc', 0, 0, w/2, 0, Math.PI*2, undefined),
                P('fillStyle', p.bgColor),
                C('fill')
            ])
        ])
    })

    it('linkMark：仅链接团画 #ccc 细线，且在 core 层之后', () => {
        // cluster 型点链接产生 isFromLink 的团（端点为非 sta 点，不额外产生伪集群）
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            pointLinks: [{ pts: [1, 2], type: ControlPointLinkType.cluster }]
        }))
        const data = useClusterCvsWorker().getClustersRenderingData()
        const linkPoly = data.find(p => p.isFromLink)
        expect(linkPoly).toBeTruthy()
        const p = useConfigStore().config
        const { log, ctx } = createCtxRecorder()
        useClusterCvsWorker().renderClusters(ctx, [linkPoly!], 'core', false, true)
        expect(log).toEqual([
            P('lineJoin', 'round'), P('lineCap', 'round'),
            ...wrapped([
                C('beginPath'), C('moveTo', 0, 0), C('lineTo', 10, 0), C('closePath'),
                P('lineWidth', (p.ptStaSize*2 - p.ptStaLineWidth)),
                P('strokeStyle', p.ptStaFillColor), C('stroke'),
                P('fillStyle', p.ptStaFillColor), C('fill')
            ]),
            ...wrapped([
                C('beginPath'), C('moveTo', 0, 0), C('lineTo', 10, 0), C('closePath'),
                P('lineWidth', p.ptStaLineWidth / 3),
                P('strokeStyle', '#ccc'), C('stroke')
            ])
        ])
    })

    it('dot 型链接不产生团（排除语义保持）', () => {
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 500, 500) ],
            pointLinks: [{ pts: [1, 2], type: ControlPointLinkType.dot }]
        }))
        expect(useClusterCvsWorker().getClustersRenderingData()).toHaveLength(0)
    })
})

describe('staStyle 拆分 - FOB 远视距简化（宿主侧，阈值公式特征）', () => {
    // 公式（pointCvsWorker.staShouldSimplify）：
    //   ratio = (ptStaSize * 2) / 视口面积；thrs = 1e-6 * (Number(staFob) || 1)；ratio < thrs 时简化
    // 默认 ptStaSize=10 → 默认阈值下的边界面积 = 20 / 1e-6 = 2e7。
    // cvsSize=[1000,1000] 且 cont 1000x1000 时，视口边长数值 = frame 的 clientWidth/Height。
    const cs = () => useConfigStore()
    function initViewArea(w: number, h: number){
        useCvsFrameStore().initDoms(
            { clientWidth: w, clientHeight: h } as unknown as HTMLDivElement,
            { clientWidth: 1000, clientHeight: 1000 } as unknown as HTMLDivElement,
        )
    }
    const fobCircleLog = (x: number, y: number): LogEntry[] => [
        C('beginPath'),
        P('fillStyle', cs().config.ptStaFillColor),
        C('arc', x, y, cs().config.ptStaSize, ...fullCircle, undefined),
        C('fill')
    ]
    const fullStaLog = (x: number, y: number): LogEntry[] => {
        const p = cs().config
        const r = p.ptStaSize, lw = p.ptStaLineWidth
        return [
            P('strokeStyle', p.ptStaExchangeLineColor),
            C('beginPath'), P('fillStyle', p.bgColor), C('arc', x, y, r+lw, ...fullCircle, undefined), C('fill'),
            C('beginPath'), P('lineWidth', lw), P('fillStyle', p.ptStaFillColor), C('arc', x, y, r, ...fullCircle, undefined), C('fill'), C('stroke')
        ]
    }

    it('面积足够大时：sta 点只画填充圆（无描边无十字），plain 点整点不画', () => {
        const sta = makePt(1, 100, 100); sta.sta = ControlPointSta.sta
        const plain = makePt(2, 200, 200); plain.sta = ControlPointSta.plain
        setup(createEmptySave({ points: [sta, plain] }))
        initViewArea(10000, 10000) // 面积 1e8，ratio = 2e-7 < 1e-6
        const staRec = createCtxRecorder()
        usePointCvsWorker().renderPoint(staRec.ctx, sta, { noOmit: true })
        expect(staRec.log).toEqual(fobCircleLog(100, 100))
        const plainRec = createCtxRecorder()
        usePointCvsWorker().renderPoint(plainRec.ctx, plain, { noOmit: true })
        expect(plainRec.log).toEqual([])
    })

    it('阈值边界：ratio === thrs 时不简化（严格小于才简化）', () => {
        const sta = makePt(1, 100, 100); sta.sta = ControlPointSta.sta
        setup(createEmptySave({ points: [sta] }))
        initViewArea(20000, 1000) // 面积 2e7，ratio = 20/2e7 = 1e-6 === thrs
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, sta, { noOmit: true })
        expect(log).toEqual(fullStaLog(100, 100))
    })

    it('staFob 系数放大阈值：同一边界面积下 staFob=2 则简化；非法值回落 1', () => {
        const sta = makePt(1, 100, 100); sta.sta = ControlPointSta.sta
        setup(createEmptySave({ points: [sta] }))
        initViewArea(20000, 1000) // 面积 2e7，ratio = 1e-6
        useEditorLocalConfigStore().staFob = 2 // thrs = 2e-6 > ratio → 简化
        const rec1 = createCtxRecorder()
        usePointCvsWorker().renderPoint(rec1.ctx, sta, { noOmit: true })
        expect(rec1.log).toEqual(fobCircleLog(100, 100))
        useEditorLocalConfigStore().staFob = 'abc' // Number('abc')=NaN → ||1 回落，thrs = 1e-6 === ratio → 不简化
        const rec2 = createCtxRecorder()
        usePointCvsWorker().renderPoint(rec2.ctx, sta, { noOmit: true })
        expect(rec2.log).toEqual(fullStaLog(100, 100))
    })

    it('active 点永不简化', () => {
        const pt = makePt(1, 100, 100)
        pt.sta = ControlPointSta.plain
        setup(createEmptySave({ points: [pt] }))
        initViewArea(10000, 10000)
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, pt, { noOmit: true, active: true })

        const arm = cs().config.ptBareSize * 2.2
        const w = cs().config.ptBareLineWidth * 1.6
        const cross = [C('moveTo', 100-arm, 100), C('lineTo', 100+arm, 100), C('moveTo', 100, 100-arm), C('lineTo', 100, 100+arm)]
        expect(log).toEqual([
            P('lineCap', 'round'),
            C('beginPath'), ...cross,
            P('lineWidth', w*2), P('strokeStyle', cs().config.bgColor), C('stroke'),
            C('beginPath'), ...cross,
            P('lineWidth', w), P('strokeStyle', '#000'), C('stroke')
        ])
    })

    it('导出时关闭 FOB（exporting=true 不简化）', () => {
        const sta = makePt(1, 100, 100); sta.sta = ControlPointSta.sta
        setup(createEmptySave({ points: [sta] }))
        initViewArea(10000, 10000)
        useRenderOptionsStore().exporting = true
        const { log, ctx } = createCtxRecorder()
        usePointCvsWorker().renderPoint(ctx, sta, { noOmit: true })
        expect(log).toEqual(fullStaLog(100, 100))
    })
})

describe('staStyle 拆分 - 团级录制缓存（挂签名缓存生命周期）', () => {
    function setupTwoSta(){
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            lines: [ createLine([1, 2]) ]
        }))
        return useClusterCvsWorker()
    }

    it('签名不变时：三个 pass 共用一次录制，跨帧复用', () => {
        const worker = setupTwoSta()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        const rec1 = data[0].rec
        expect(rec1).toBeTruthy()
        worker.renderClusters(createCtxRecorder().ctx, data, 'body')
        worker.renderClusters(createCtxRecorder().ctx, data, 'core', false, true)
        expect(data[0].rec).toBe(rec1)
        // 下一帧（视角移动语义：签名不变）
        const data2 = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data2, 'carpet')
        expect(data2[0].rec).toBe(rec1)
    })

    it('几何签名变化（移动成员点）后重录', () => {
        const worker = setupTwoSta()
        const data1 = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data1, 'carpet')
        const rec1 = data1[0].rec
        useSaveStore().getPtById(1)!.pos = [5, 5]
        const data2 = worker.getClustersRenderingData()
        expect(data2[0]).not.toBe(data1[0])
        worker.renderClusters(createCtxRecorder().ctx, data2, 'carpet')
        expect(data2[0].rec).toBeTruthy()
        expect(data2[0].rec).not.toBe(rec1)
    })

    it('palette 变化（bgColor）触发重录，回放内容随之更新', () => {
        const worker = setupTwoSta()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        const rec1 = data[0].rec
        useConfigStore().config.bgColor = '#123456'
        const rec2 = createCtxRecorder()
        worker.renderClusters(rec2.ctx, data, 'carpet')
        expect(data[0].rec).not.toBe(rec1)
        expect(rec2.log).toContainEqual(P('strokeStyle', '#123456'))
    })

    it('transparentMode 翻转触发重录，还原后稳定', () => {
        const worker = setupTwoSta()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet', true)
        const recTm = data[0].rec
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        expect(data[0].rec).not.toBe(recTm)
        const recBack = data[0].rec
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        expect(data[0].rec).toBe(recBack)
    })
})

describe('团级签名范围扩展（线路属性与邻点位置）', () => {
    function setupTwoSta(){
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            lines: [ createLine([1, 2]), createLine([1, 2]) ]
        }))
        return useClusterCvsWorker()
    }

    it('线路属性（color/locked/type/parent）变化触发重录', () => {
        const worker = setupTwoSta()
        let data = worker.getClustersRenderingData()
        worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
        const [line, other] = useSaveStore().save!.lines
        const mutations = [
            () => { line.color = '#00ff00' },
            () => { line.locked = true },
            () => { line.type = LineType.terrain },
            () => { line.parent = other.id },
        ]
        for(const m of mutations){
            const recBefore = data[0].rec
            m()
            data = worker.getClustersRenderingData()
            //几何未变，poly 对象命中几何缓存复用，但录制必须作废重录
            worker.renderClusters(createCtxRecorder().ctx, data, 'carpet')
            expect(data[0].rec).toBeTruthy()
            expect(data[0].rec).not.toBe(recBefore)
        }
    })

    it('free 点线内邻点移动：签名失效且几何缓存不得过期命中（poly 对象重建）', () => {
        const p1 = makePt(1, 0, 0); p1.free = true
        const p2 = makePt(2, 10, 0); p2.free = true
        const p3 = makePt(3, 0, 10); p3.free = true
        const p4 = makePt(4, -40, 0); p4.sta = ControlPointSta.plain
        setup(createEmptySave({
            points: [p1, p2, p3, p4],
            lines: [ createLine([4, 1, 2, 3]) ]
        }))
        const worker = useClusterCvsWorker()
        const data1 = worker.getClustersRenderingData()
        const cluster1 = data1.find(p => !p.isFromLink)
        expect(cluster1).toBeTruthy()
        expect(cluster1!.pts.length).toBe(3)
        //p4 不属于团、也不与任何成员点重合，仅作为 p1 的线内邻点影响方向候选
        useSaveStore().getPtById(4)!.pos = [-40, 40]
        const data2 = worker.getClustersRenderingData()
        const cluster2 = data2.find(p => !p.isFromLink)
        expect(cluster2).toBeTruthy()
        expect(cluster2).not.toBe(cluster1)
    })
})

describe('回放器状态隔离（约束 4）', () => {
    it('回放中的状态设置在 restore 后全部还原；空指令列表不触碰 ctx', () => {
        // 带状态栈的假 ctx：save 压栈、restore 弹栈
        const props: Record<string, unknown> = { fillStyle: '#aaa', strokeStyle: '#bbb', lineWidth: 1, globalAlpha: 1, lineJoin: 'miter', lineCap: 'butt' }
        const stack: Record<string, unknown>[] = []
        let saveCount = 0
        const ctx = {
            save(){ saveCount++; stack.push({ ...props }) },
            restore(){ Object.assign(props, stack.pop()!) },
            beginPath(){}, closePath(){}, moveTo(){}, lineTo(){}, arc(){}, fill(){}, stroke(){},
        } as unknown as CvsContext
        const resolve = (p: string | { $colorRef: string }) => typeof p === 'string' ? p : '#000'

        replayStaInstructions([], ctx, resolve)
        expect(saveCount).toBe(0)

        const before = { ...props }
        replayStaInstructions([
            { op: 'set', p: 'fillStyle', v: '#ff0000' },
            { op: 'set', p: 'globalAlpha', v: 0.5 },
            { op: 'set', p: 'lineWidth', v: 99 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'arc', args: [0, 0, 5, 0, Math.PI * 2] },
            { op: 'call', m: 'fill' },
        ], ctx, resolve)
        expect(saveCount).toBe(1)
        expect(props).toEqual(before)
    })
})

describe('双适配器一致性（执行 vs 录制+回放，Batch A 步骤 3）', () => {
    // 确定性合成 resolver：字符串直返，palette/line 引用映射为可读标记
    const resolve: StaPaintResolver = p =>
        typeof p === 'string' ? p : p.$colorRef === 'palette' ? `pal:${p.key}` : `line:${p.lineId}`
    const frame = (transparentMode = false): StaRenderFrameContext =>
        ({ exporting: false, transparentMode, palette: getStaPalette() })

    // 同一脚本分别驱动两条路径，ctx 日志必须一致。
    // 回放路径自带 save/restore 包裹（约束 4），执行路径的包裹在 worker 调用点，
    // 此处比较前剥掉回放的包裹层（隔离边界由上一 describe 单独锁定）
    const stripWrapper = (log: LogEntry[]) =>
        log.filter(e => !(e.kind === 'call' && (e.name === 'save' || e.name === 'restore')))
    function runViaExecutor(script: (c: StaCanvasExecutor) => void){
        const rec = createCtxRecorder()
        script(new StaCanvasExecutor(rec.ctx, resolve))
        return rec.log
    }
    function runViaRecorder(script: (c: StaCanvasRecorder) => void){
        const recorder = new StaCanvasRecorder()
        script(recorder)
        const rec = createCtxRecorder()
        replayStaInstructions(recorder.instructions, rec.ctx, resolve)
        return stripWrapper(rec.log)
    }

    it('StaCanvas 全表面：矩形/虚线/文本/属性读回/arc 可选参数', () => {
        const script = (c: StaCanvasExecutor | StaCanvasRecorder) => {
            c.strokeRect(1, 2, 30, 40)
            c.fillStyle = '#123'
            c.fillRect(5, 6, 7, 8)
            c.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
            c.setLineDash([2, 3])
            c.lineWidth = 2
            c.lineWidth = c.lineWidth * 2 //属性读回：两适配器各自持有本地状态
            c.globalAlpha = 0.5
            c.lineJoin = 'bevel'
            c.lineCap = 'square'
            c.beginPath()
            c.arc(0, 0, 5, 0, Math.PI)        //省略 counterClockwise
            c.arc(0, 0, 6, 0, Math.PI, true)  //显式 counterClockwise
            c.stroke()
            //曲线族：quadratic/bezier/arcTo/ellipse（省略与显式 ccw）/roundRect（数值与元组 radii）
            c.beginPath()
            c.moveTo(0, 0)
            c.quadraticCurveTo(1, 2, 3, 4)
            c.bezierCurveTo(1, 2, 3, 4, 5, 6)
            c.arcTo(0, 0, 10, 0, 5)
            c.ellipse(0, 0, 5, 3, 0.5, 0, Math.PI)
            c.ellipse(0, 0, 5, 3, 0.5, 0, Math.PI, true)
            c.roundRect(1, 2, 30, 40, 5)
            c.roundRect(1, 2, 30, 40, [1, 2, 3, 4])
            c.stroke()
            c.setLineDash([])
            //文本绘制：属性赋值与读回、fillText/strokeText
            c.font = { fontSize: 12, weight: 'bold' }
            c.font = { fontSize: c.font.fontSize / 2 }
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillText('站名', 10, 20)
            c.strokeText('sub', 10, 24)
        }
        expect(runViaExecutor(script)).toEqual(runViaRecorder(script))
    })

    const mkLine = (id: number, overrides?: Partial<StaPointInfo['relatedLines'][number]>) => ({
        id,
        parent: undefined,
        type: LineType.common,
        locked: false,
        color: { base: '#f00', ref: { $colorRef: 'line', lineId: id } as const },
        ...overrides
    })
    const mkInfo = (overrides?: Partial<StaPointInfo>): StaPointInfo => ({
        id: 1,
        pos: [100, 100],
        dir: ControlPointDir.vertical,
        free: false,
        sta: ControlPointSta.sta,
        size: 1,
        relatedLines: [mkLine(7)],
        active: false,
        ...overrides
    })
    const pointScenarios: [string, StaPointInfo][] = [
        ['普通点十字（非 sta、vertical）', mkInfo({ sta: ControlPointSta.plain, relatedLines: [] })],
        ['sta 线路族圆圈（strokeStyle 走 line ref）', mkInfo()],
        ['sta 非族共点（换乘描边 exchange 描边 + bg 垫圆）', mkInfo({ relatedLines: [mkLine(7), mkLine(8)] })],
        ['active 点（倍率 + markActive）', mkInfo({ active: true })],
        ['free 点双十字（含空心）', mkInfo({ sta: ControlPointSta.plain, free: true, relatedLines: [] })],
        ['全锁定不渲染（空日志）', mkInfo({ sta: ControlPointSta.plain, relatedLines: [mkLine(7, { locked: true })] })],
    ]
    for(const [name, info] of pointScenarios){
        it(`点级：${name}`, () => {
            const script = (c: StaCanvasExecutor | StaCanvasRecorder) =>
                defaultStaStyle.drawPoint(info, c, frame())
            expect(runViaExecutor(script)).toEqual(runViaRecorder(script))
        })
    }

    const mkCluster = (overrides?: Partial<StaClusterInfo>): StaClusterInfo => ({
        pts: [],
        outline: [[0, 0], [10, 0], [10, 10], [0, 10]],
        maxStaSize: 1,
        isFromLink: false,
        bbox: [0, 0, 10, 10],
        ill: false,
        ...overrides
    })
    const clusterScenarios: [string, StaClusterInfo, boolean][] = [
        ['正常团（carpet/body/core 槽）', mkCluster(), false],
        ['透明模式（仅 carpet 槽，alpha 0.7 后复原）', mkCluster(), true],
        ['退化团 ill（圆点兜底）', mkCluster({ ill: true }), false],
        ['链接团（linkMark 槽）', mkCluster({ isFromLink: true }), false],
    ]
    const slotNames = ['carpet', 'body', 'core', 'linkMark', 'top'] as const
    for(const [name, info, transparent] of clusterScenarios){
        it(`团级：${name}`, () => {
            // 执行路径：五个槽各包一个 ctx 记录器
            const execRecs = slotNames.map(() => createCtxRecorder())
            const execSlots = Object.fromEntries(slotNames.map((s, i) =>
                [s, new StaCanvasExecutor(execRecs[i].ctx, resolve)])) as unknown as StaClusterLayeredCanvas
            defaultStaStyle.drawCluster(info, execSlots, frame(transparent))
            // 录制路径：五个槽各一份录制，逐槽回放
            const recorders = slotNames.map(() => new StaCanvasRecorder())
            const recSlotsObj = Object.fromEntries(slotNames.map((s, i) =>
                [s, recorders[i]])) as unknown as StaClusterLayeredCanvas
            defaultStaStyle.drawCluster(info, recSlotsObj, frame(transparent))
            slotNames.forEach((_, i) => {
                const rec = createCtxRecorder()
                replayStaInstructions(recorders[i].instructions, rec.ctx, resolve)
                expect(execRecs[i].log).toEqual(stripWrapper(rec.log))
            })
        })
    }
})

describe('渐变与 drawImage（约束 5 句柄间接，2026-10-27）', () => {
    // 确定性合成 resolver：字符串直返，palette/line 引用映射为可读标记
    const resolve: StaPaintResolver = p =>
        typeof p === 'string' ? p : p.$colorRef === 'palette' ? `pal:${p.key}` : `line:${p.lineId}`

    it('recorder 录渐变/drawImage 为指令；play 进新 recorder 结构一致（渐变 id 重新分配）', () => {
        const a = new StaCanvasRecorder()
        const g = a.createLinearGradient(0, 0, 10, 0)
        g.addColorStop(0, '#fff')
        g.addColorStop(1, { $colorRef: 'palette', key: 'exchange' })
        a.fillStyle = g
        const rg = a.createRadialGradient(0, 0, 1, 0, 0, 5)
        a.strokeStyle = rg
        a.drawImage('data:image/png;base64,AAAA', 1, 2, 3, 4)
        expect(a.instructions).toEqual([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradientStop', id: 0, offset: 0, v: '#fff' },
            { op: 'gradientStop', id: 0, offset: 1, v: { $colorRef: 'palette', key: 'exchange' } },
            { op: 'set', p: 'fillStyle', v: { $gradientRef: 0 } },
            { op: 'gradient', id: 1, kind: 'radial', args: [0, 0, 1, 0, 0, 5] },
            { op: 'set', p: 'strokeStyle', v: { $gradientRef: 1 } },
            { op: 'call', m: 'drawImage', args: ['data:image/png;base64,AAAA', 1, 2, 3, 4] },
        ])
        const b = new StaCanvasRecorder()
        playStaInstructions(a.instructions, b)
        expect(b.instructions).toEqual(a.instructions)
    })

    it('executor：渐变包装真实句柄，addColorStop 颜色经 resolve，fillStyle 赋真实渐变', () => {
        const log: unknown[][] = []
        const rawGrad = { addColorStop: (o: number, c: string) => { log.push(['stop', o, c]) } }
        const ctx = {
            createLinearGradient: (...args: number[]) => { log.push(['lin', ...args]); return rawGrad },
            set fillStyle(v: unknown){ log.push(['fill', v]) },
        } as unknown as CvsContext
        const c = new StaCanvasExecutor(ctx, resolve)
        const g = c.createLinearGradient(0, 0, 10, 0)
        g.addColorStop(0, '#fff')
        g.addColorStop(1, { $colorRef: 'palette', key: 'bg' })
        c.fillStyle = g
        expect(log).toEqual([
            ['lin', 0, 0, 10, 0],
            ['stop', 0, '#fff'],
            ['stop', 1, 'pal:bg'],
            ['fill', rawGrad],
        ])
    })

    it('replay：渐变指令重建真实渐变并赋给 fillStyle；drawImage 未就绪跳过', () => {
        const log: unknown[][] = []
        const rawGrad = { addColorStop: (o: number, c: string) => { log.push(['stop', o, c]) } }
        const ctx = {
            save(){}, restore(){},
            createRadialGradient: (...args: number[]) => { log.push(['rad', ...args]); return rawGrad },
            set fillStyle(v: unknown){ log.push(['fill', v]) },
            drawImage: (...args: unknown[]) => { log.push(['img', ...args]) },
        } as unknown as CvsContext
        replayStaInstructions([
            { op: 'gradient', id: 0, kind: 'radial', args: [0, 0, 1, 0, 0, 5] },
            { op: 'gradientStop', id: 0, offset: 0, v: { $colorRef: 'palette', key: 'bg' } },
            { op: 'set', p: 'fillStyle', v: { $gradientRef: 0 } },
            { op: 'call', m: 'drawImage', args: ['data:image/png;base64,AAAA', 1, 2, 3, 4] },
        ], ctx, resolve)
        expect(log).toEqual([
            ['rad', 0, 0, 1, 0, 0, 5],
            ['stop', 0, 'pal:bg'],
            ['fill', rawGrad],
        ])
    })

    it('drawImage 经 imgCache：未就绪跳过，loader 注入就绪后绘制', () => {
        const drawn: unknown[][] = []
        const ctx = { drawImage: (...args: unknown[]) => { drawn.push(args) } } as unknown as CvsContext
        const url = 'data:image/png;base64,AAAA'
        const c = new StaCanvasExecutor(ctx, resolve)
        //node 无内建解码器、未注入 loader → 跳过
        c.drawImage(url, 1, 2, 3, 4)
        expect(drawn).toHaveLength(0)
        const fakeImg = { __img: 1 } as unknown as CanvasImageSource
        setStaImageLoader((u) => u === url ? fakeImg : undefined)
        try{
            clearStaImageCache()
            c.drawImage(url, 1, 2, 3, 4)
            expect(drawn).toEqual([[fakeImg, 1, 2, 3, 4]])
        }
        finally{
            setStaImageLoader(undefined)
            clearStaImageCache()
        }
    })

    it('recorder 录 pattern 为指令；play 往返结构一致（标记与传输同形）', () => {
        const a = new StaCanvasRecorder()
        const p = a.createPattern('data:image/png;base64,AAAA', 'repeat-x')
        a.fillStyle = p
        a.fillRect(1, 2, 3, 4)
        expect(a.instructions).toEqual([
            { op: 'pattern', id: 0, v: 'data:image/png;base64,AAAA', repeat: 'repeat-x' },
            { op: 'set', p: 'fillStyle', v: { $patternRef: 0 } },
            { op: 'call', m: 'fillRect', args: [1, 2, 3, 4] },
        ])
        const b = new StaCanvasRecorder()
        playStaInstructions(a.instructions, b)
        expect(b.instructions).toEqual(a.instructions)
    })

    it('executor：pattern 未就绪跳过赋值，经 imgCache 就绪后创建真实 pattern 赋给画笔', () => {
        const log: unknown[][] = []
        const rawPattern = { __pattern: 1 } as unknown as CanvasPattern
        const ctx = {
            createPattern: (...args: unknown[]) => { log.push(['mk', ...args]); return rawPattern },
            set fillStyle(v: unknown){ log.push(['fill', v]) },
        } as unknown as CvsContext
        const url = 'data:image/png;base64,BBBB'
        const c = new StaCanvasExecutor(ctx, resolve)
        c.fillStyle = c.createPattern(url, 'repeat-x')
        expect(log).toEqual([])  //未注入 loader：注册但不赋值
        const fakeImg = { __img: 1 } as unknown as CanvasImageSource
        setStaImageLoader((u) => u === url ? fakeImg : undefined)
        try{
            clearStaImageCache()
            const c2 = new StaCanvasExecutor(ctx, resolve)
            c2.fillStyle = c2.createPattern(url, 'repeat-x')
            expect(log).toEqual([
                ['mk', fakeImg, 'repeat-x'],
                ['fill', rawPattern],
            ])
        }
        finally{
            setStaImageLoader(undefined)
            clearStaImageCache()
        }
    })

    it('replay：pattern 指令经 imgCache 建真实 pattern 并赋给画笔；未就绪跳过', () => {
        const log: unknown[][] = []
        const rawPattern = { __pattern: 1 } as unknown as CanvasPattern
        const ctx = {
            save(){}, restore(){},
            createPattern: (...args: unknown[]) => { log.push(['mk', ...args]); return rawPattern },
            set fillStyle(v: unknown){ log.push(['fill', v]) },
        } as unknown as CvsContext
        const intrs: Parameters<typeof replayStaInstructions>[0] = [
            { op: 'pattern', id: 0, v: 'data:image/png;base64,AAAA', repeat: 'no-repeat' },
            { op: 'set', p: 'fillStyle', v: { $patternRef: 0 } },
        ]
        replayStaInstructions(intrs, ctx, resolve)
        expect(log).toEqual([])
        const fakeImg = { __img: 1 } as unknown as CanvasImageSource
        setStaImageLoader(() => fakeImg)
        try{
            clearStaImageCache()
            replayStaInstructions(intrs, ctx, resolve)
            expect(log).toEqual([
                ['mk', fakeImg, 'no-repeat'],
                ['fill', rawPattern],
            ])
        }
        finally{
            setStaImageLoader(undefined)
            clearStaImageCache()
        }
    })
})

describe('团级 downplay 聚合（Batch B：clusterRule 落地 + default 切 all）', () => {
    const NOW = new Date('2026-01-01').getTime()
    const FUTURE = new Date('2029-01-01').getTime()
    const gray = (c: string) => useColorProcStore().colorProcDownplay.convert(c)
    /** 导出模式 + 时间预览开启：time.open 在未来的线路/span 淡化 */
    function enableTimeDownplay(){
        const ro = useRenderOptionsStore()
        ro.exporting = true
        ro.timeMoment = NOW
        ro.timeConfig = { enabledPreview: true }
    }

    it('全成员点全淡化：团 body/core 应用淡化映射；淡化切换逐帧生效（引用不烘焙，不重录）', () => {
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            lines: [ createLine([1, 2], { color: '#ff0000', time: { open: FUTURE } }) ]
        }))
        enableTimeDownplay()
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        const p = useConfigStore().config
        const bodyRec = createCtxRecorder()
        worker.renderClusters(bodyRec.ctx, data, 'body')
        expect(bodyRec.log).toContainEqual(P('strokeStyle', gray(p.ptStaExchangeLineColor)))
        const coreRec = createCtxRecorder()
        worker.renderClusters(coreRec.ctx, data, 'core')
        expect(coreRec.log).toContainEqual(P('fillStyle', gray(p.ptStaFillColor)))
        //carpet 的 bg 挖空层是擦除语义（字符串色值），不随淡化变
        const carpetRec = createCtxRecorder()
        worker.renderClusters(carpetRec.ctx, data, 'carpet')
        expect(carpetRec.log).toContainEqual(P('strokeStyle', p.bgColor))
        //淡化是帧级状态：时间推进到开通后，逐帧解析回原色，录制对象不变（不触发重录）
        const rec1 = data[0].rec
        useRenderOptionsStore().timeMoment = new Date('2030-01-01').getTime()
        const bodyRec2 = createCtxRecorder()
        worker.renderClusters(bodyRec2.ctx, data, 'body')
        expect(bodyRec2.log).toContainEqual(P('strokeStyle', p.ptStaExchangeLineColor))
        expect(data[0].rec).toBe(rec1)
    })

    it("'all' 保守：任一成员点存活则团保持原色", () => {
        //团 {1,2}；线路 A[1,2] 淡化，线路 B[2,3] 未淡化 → pt2 存活
        const p3 = makePt(3, 20, 0); p3.sta = ControlPointSta.plain
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0), p3 ],
            lines: [
                createLine([1, 2], { color: '#ff0000', time: { open: FUTURE } }),
                createLine([2, 3], { color: '#00ff00' })
            ]
        }))
        enableTimeDownplay()
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        const p = useConfigStore().config
        const bodyRec = createCtxRecorder()
        worker.renderClusters(bodyRec.ctx, data, 'body')
        expect(bodyRec.log).toContainEqual(P('strokeStyle', p.ptStaExchangeLineColor))
    })

    it('line ref 聚合规则：all/any/none 与无成员点回退（直接断言解析器）', () => {
        //团 {1,2,3} 在线路 A 上；TimeSlice 仅淡化 span(1→2)：
        //pt1 全淡化、pt2 交界（任一未淡化→存活）、pt3 存活
        const lineA = createLine([1, 2, 3], { color: '#ff0000' })
        const p4 = makePt(4, 100, 100); p4.sta = ControlPointSta.plain
        const lineC = createLine([4], { color: '#00ff00' })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0), makePt(3, 20, 0), p4 ],
            lines: [ lineA, lineC ],
            timeSlices: [ createTimeSlice({ line: lineA.id, fromPt: 1, toPt: 2, time: { open: FUTURE } }) ]
        }))
        enableTimeDownplay()
        const palette = getStaPalette()
        const pts = [1, 2, 3].map(id => useSaveStore().getPtById(id)!)
        const resolve = createClusterPaintResolver(pts, palette)
        //all：任一成员存活 → 存活侧原版色
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, clusterRule: 'all' })).toBe('#ff0000')
        expect(resolve({ $colorRef: 'line', lineId: lineA.id })).toBe('#ff0000') //缺省 all
        //any：任一成员全淡化 → 淡化色
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, clusterRule: 'any' })).toBe(gray('#ff0000'))
        //none：恒未淡化基础色
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, clusterRule: 'none' })).toBe('#ff0000')
        //团内无该线成员点 → 整线实际色
        expect(resolve({ $colorRef: 'line', lineId: lineC.id })).toBe('#00ff00')
        //palette ref 对全体成员点聚合：pt1 唯一线路在 pt1 处全淡化 → any 成立、all 不成立
        expect(resolve({ $colorRef: 'palette', key: 'exchange', clusterRule: 'any' })).toBe(gray(palette.exchange))
        expect(resolve({ $colorRef: 'palette', key: 'exchange', clusterRule: 'all' })).toBe(palette.exchange)
        expect(resolve({ $colorRef: 'palette', key: 'exchange', clusterRule: 'none' })).toBe(palette.exchange)
    })
})

describe('line ref atPt（团内空间差异化淡化，docs 8.3-2 末条）', () => {
    const NOW = new Date('2026-01-01').getTime()
    const FUTURE = new Date('2029-01-01').getTime()
    const gray = (c: string) => useColorProcStore().colorProcDownplay.convert(c)
    function enableTimeDownplay(){
        const ro = useRenderOptionsStore()
        ro.exporting = true
        ro.timeMoment = NOW
        ro.timeConfig = { enabledPreview: true }
    }

    it('团级解析器：atPt 命中成员点按该点位置做点级决议（clusterRule 不参与），未命中回退聚合', () => {
        //团 {1,2,3} 在线路 A 上；TimeSlice 仅淡化 span(1→2)：pt1 全淡化、pt2 交界存活、pt3 存活
        const lineA = createLine([1, 2, 3], { color: '#ff0000' })
        const p4 = makePt(4, 100, 100); p4.sta = ControlPointSta.plain
        const lineC = createLine([4], { color: '#00ff00' })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0), makePt(3, 20, 0), p4 ],
            lines: [ lineA, lineC ],
            timeSlices: [ createTimeSlice({ line: lineA.id, fromPt: 1, toPt: 2, time: { open: FUTURE } }) ]
        }))
        enableTimeDownplay()
        const palette = getStaPalette()
        const pts = [1, 2, 3].map(id => useSaveStore().getPtById(id)!)
        const resolve = createClusterPaintResolver(pts, palette)
        //atPt 命中成员点：按该点位置做点级决议（淡化逐帧生效）
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 1 })).toBe(gray('#ff0000'))
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 2 })).toBe('#ff0000')
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 3 })).toBe('#ff0000')
        //atPt 命中时 clusterRule 不参与：'none' 也按该点淡化决议
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 1, clusterRule: 'none' })).toBe(gray('#ff0000'))
        //atPt 非团成员：回退常规聚合（'all' 缺省 → 任一存活取存活色）
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 4 })).toBe('#ff0000')
        //atPt 是团成员但不在该线路上：回退聚合 → 该线无团成员 → 整线实际色
        expect(resolve({ $colorRef: 'line', lineId: lineC.id, atPt: 3 })).toBe('#00ff00')
    })

    it('atPt 逐帧生效：淡化状态变化不改录制对象（引用解析，不回退烘焙）', () => {
        const lineA = createLine([1, 2], { color: '#ff0000', time: { open: FUTURE } })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0) ],
            lines: [ lineA ]
        }))
        enableTimeDownplay()
        const style: StationStyle = {
            id: 'atpt-test-style',
            displayName: 'atPt 测试',
            drawCluster(info, layers){
                layers.body.strokeStyle = { $colorRef: 'line', lineId: lineA.id, atPt: info.pts[0].id }
            },
            drawPoint(){},
            meta: () => ({})
        }
        registerStaStyle(style)
        try{
            useConfigStore().config.staStyleChain = [style.id]
            const worker = useClusterCvsWorker()
            const data = worker.getClustersRenderingData()
            const bodyRec = createCtxRecorder()
            worker.renderClusters(bodyRec.ctx, data, 'body')
            expect(bodyRec.log).toContainEqual(P('strokeStyle', gray('#ff0000')))
            const rec1 = data[0].rec
            //时间推进到线路开通后：atPt 决议随帧更新，录制不重建
            useRenderOptionsStore().timeMoment = new Date('2030-01-01').getTime()
            const bodyRec2 = createCtxRecorder()
            worker.renderClusters(bodyRec2.ctx, data, 'body')
            expect(bodyRec2.log).toContainEqual(P('strokeStyle', '#ff0000'))
            expect(data[0].rec).toBe(rec1)
        }finally{
            unregisterStaStyle(style.id)
        }
    })

    it('点级录制：line ref atPt 按指定点位置决议（执行适配器路径）', () => {
        //线路 [1,2,3]；TimeSlice 淡化 span(2→3)：pt1 存活、pt3 全淡化
        const lineA = createLine([1, 2, 3], { color: '#ff0000' })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0), makePt(3, 20, 0) ],
            lines: [ lineA ],
            timeSlices: [ createTimeSlice({ line: lineA.id, fromPt: 2, toPt: 3, time: { open: FUTURE } }) ]
        }))
        enableTimeDownplay()
        const style: StationStyle = {
            id: 'atpt-test-style',
            displayName: 'atPt 测试',
            drawPoint(info, ctx){
                ctx.strokeStyle = { $colorRef: 'line', lineId: lineA.id, atPt: 3 }
                ctx.beginPath()
                ctx.arc(info.pos[0], info.pos[1], 5, 0, 2*Math.PI)
                ctx.stroke()
                ctx.strokeStyle = { $colorRef: 'line', lineId: lineA.id }
                ctx.beginPath()
                ctx.arc(info.pos[0], info.pos[1], 5, 0, 2*Math.PI)
                ctx.stroke()
            },
            drawCluster(){},
            meta: () => ({})
        }
        registerStaStyle(style)
        try{
            useConfigStore().config.staStyleChain = [style.id]
            const pt1 = useSaveStore().getPtById(1)!
            pt1.sta = ControlPointSta.sta
            const { log, ctx } = createCtxRecorder()
            usePointCvsWorker().renderPoint(ctx, pt1, { noOmit: true })
            //atPt=3（全淡化）→ 淡化色；不带 atPt 按 pt1 自身位置决议 → 存活原色
            const strokes = log.filter((e): e is Extract<LogEntry, { kind: 'prop' }> => e.kind==='prop' && e.name==='strokeStyle').map(e => e.value)
            expect(strokes).toEqual([gray('#ff0000'), '#ff0000'])
        }finally{
            unregisterStaStyle(style.id)
        }
    })
})

describe('点级 line ref：该线不经过当前点时回退整线实际色（verify-parent 回归）', () => {
    it('支线专属车站用主线 line ref 着色，解析为主线色而非 #999', () => {
        //主线 [1,3]（pts≥2，有 span 结构，pt2 不在其上）；支线 [2] parent=主线
        const main = createLine([1, 3], { color: '#ff0000' })
        const branch = createLine([2], { parent: main.id, color: '#00ff00' })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 50, 0), makePt(3, 100, 0) ],
            lines: [ main, branch ]
        }))
        const style: StationStyle = {
            id: 'verify-parent-style',
            displayName: '验证-支线取主线色parent',
            drawPoint(info, ctx){
                const branchLine = info.relatedLines.find(l => l.parent)
                ctx.fillStyle = branchLine?.parent !== undefined
                    ? { $colorRef: 'line', lineId: branchLine.parent }
                    : { $colorRef: 'palette', key: 'mark' }
                ctx.beginPath()
                ctx.arc(info.pos[0], info.pos[1], 5, 0, 2*Math.PI)
                ctx.fill()
            },
            drawCluster(){},
            meta: () => ({})
        }
        registerStaStyle(style)
        try{
            useConfigStore().config.staStyleChain = [style.id]
            const pt2 = useSaveStore().getPtById(2)!
            pt2.sta = ControlPointSta.sta
            const { log, ctx } = createCtxRecorder()
            usePointCvsWorker().renderPoint(ctx, pt2, { noOmit: true })
            //主线不经过 pt2：span 决议与 relatedLines 查找均落空，回退整线实际色
            expect(log).toContainEqual(P('fillStyle', '#ff0000'))
        }finally{
            unregisterStaStyle(style.id)
        }
    })
})

describe('line ref side（方向差异化淡化：按指定侧相邻 span 决议）', () => {
    const NOW = new Date('2026-01-01').getTime()
    const FUTURE = new Date('2029-01-01').getTime()
    const gray = (c: string) => useColorProcStore().colorProcDownplay.convert(c)
    function enableTimeDownplay(){
        const ro = useRenderOptionsStore()
        ro.exporting = true
        ro.timeMoment = NOW
        ro.timeConfig = { enabledPreview: true }
    }
    //线路 A[1,2,3]；TimeSlice 仅淡化 span(1→2)：span0(1→2) 淡化、span1(2→3) 存活
    function setupSideFixture(){
        const lineA = createLine([1, 2, 3], { color: '#ff0000' })
        setup(createEmptySave({
            points: [ makePt(1, 0, 0), makePt(2, 10, 0), makePt(3, 20, 0) ],
            lines: [ lineA ],
            timeSlices: [ createTimeSlice({ line: lineA.id, fromPt: 1, toPt: 2, time: { open: FUTURE } }) ]
        }))
        enableTimeDownplay()
        return lineA
    }

    it('点级 side 决议：交界点两侧各自取本侧 span 色；端点缺侧回退常规决议', () => {
        const lineA = setupSideFixture()
        //pt2（idx1）交界：prev 侧 = span0（淡化）、next 侧 = span1（存活）
        expect(getStaColorFromSpanSide(lineA, 2, 'prev')).toBe(gray('#ff0000'))
        expect(getStaColorFromSpanSide(lineA, 2, 'next')).toBe('#ff0000')
        expect(getStaDownplayedFromSpanSide(lineA, 2, 'prev')).toBe(true)
        expect(getStaDownplayedFromSpanSide(lineA, 2, 'next')).toBe(false)
        //pt1（idx0 端点）：prev 缺侧 → 回退常规决议（相邻 span 仅 span0 → 淡化）
        expect(getStaColorFromSpanSide(lineA, 1, 'prev')).toBe(gray('#ff0000'))
        expect(getStaColorFromSpanSide(lineA, 1, 'next')).toBe(gray('#ff0000'))
        //pt3（idx2 端点）：next 缺侧 → 回退常规决议（相邻 span 仅 span1 → 存活）
        expect(getStaColorFromSpanSide(lineA, 3, 'prev')).toBe('#ff0000')
        expect(getStaColorFromSpanSide(lineA, 3, 'next')).toBe('#ff0000')
        //不在该线路上的点 → undefined
        expect(getStaColorFromSpanSide(lineA, 999, 'prev')).toBeUndefined()
        expect(getStaDownplayedFromSpanSide(lineA, 999, 'next')).toBeUndefined()
    })

    it('团级 side 聚合：逐成员点按该侧 span 判定后按 clusterRule 聚合', () => {
        const lineA = setupSideFixture()
        const palette = getStaPalette()
        const pts = [1, 2, 3].map(id => useSaveStore().getPtById(id)!)
        const resolve = createClusterPaintResolver(pts, palette)
        //side=prev：pt1 缺侧回退常规（淡化）、pt2 prev=span0（淡化）、pt3 prev=span1（存活）
        //→ all 不成立（取存活侧原版色）、any 成立（淡化色）、none 恒原版色
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, side: 'prev', clusterRule: 'all' })).toBe('#ff0000')
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, side: 'prev', clusterRule: 'any' })).toBe(gray('#ff0000'))
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, side: 'prev', clusterRule: 'none' })).toBe('#ff0000')
        //side=next：pt1 next=span0（淡化）、pt2/pt3 next=span1（存活）
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, side: 'next', clusterRule: 'all' })).toBe('#ff0000')
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, side: 'next', clusterRule: 'any' })).toBe(gray('#ff0000'))
    })

    it('atPt 与 side 叠加：按 atPt 点的该侧 span 做点级决议（clusterRule 不参与）', () => {
        const lineA = setupSideFixture()
        const palette = getStaPalette()
        const pts = [1, 2, 3].map(id => useSaveStore().getPtById(id)!)
        const resolve = createClusterPaintResolver(pts, palette)
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 2, side: 'prev' })).toBe(gray('#ff0000'))
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 2, side: 'next' })).toBe('#ff0000')
        //atPt 命中时 clusterRule 不参与：'none' 也按该侧决议
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 2, side: 'prev', clusterRule: 'none' })).toBe(gray('#ff0000'))
        //atPt 非团成员：回退 side 聚合（any → 淡化色）
        expect(resolve({ $colorRef: 'line', lineId: lineA.id, atPt: 999, side: 'prev', clusterRule: 'any' })).toBe(gray('#ff0000'))
    })

    it('点级执行适配器路径：side 经 createPointPaintResolver 逐帧解析', () => {
        const lineA = setupSideFixture()
        const style: StationStyle = {
            id: 'side-test-style',
            displayName: 'side 测试',
            drawPoint(info, ctx){
                ctx.strokeStyle = { $colorRef: 'line', lineId: lineA.id, side: 'prev' }
                ctx.beginPath()
                ctx.arc(info.pos[0], info.pos[1], 5, 0, 2*Math.PI)
                ctx.stroke()
                ctx.strokeStyle = { $colorRef: 'line', lineId: lineA.id, side: 'next' }
                ctx.beginPath()
                ctx.arc(info.pos[0], info.pos[1], 5, 0, 2*Math.PI)
                ctx.stroke()
            },
            drawCluster(){},
            meta: () => ({})
        }
        registerStaStyle(style)
        try{
            useConfigStore().config.staStyleChain = [style.id]
            const pt2 = useSaveStore().getPtById(2)!
            pt2.sta = ControlPointSta.sta
            const { log, ctx } = createCtxRecorder()
            usePointCvsWorker().renderPoint(ctx, pt2, { noOmit: true })
            //pt2 交界：prev 侧淡化色、next 侧原版色
            const strokes = log.filter((e): e is Extract<LogEntry, { kind: 'prop' }> => e.kind==='prop' && e.name==='strokeStyle').map(e => e.value)
            expect(strokes).toEqual([gray('#ff0000'), '#ff0000'])
        }finally{
            unregisterStaStyle(style.id)
        }
    })
})
