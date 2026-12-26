// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useSaveStore } from "../../stores/saveStore";
import { ControlPoint, ControlPointSta, Line } from "../../save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { Coord } from "aarc-core/models/coord";
import { useCvsBlocksControlStore } from "../common/cvs";
import { useSnapStore } from "aarc-core/models/stores/snapStore";
import { ptInLineIndices } from "aarc-core/utils/lineUtils/ptInLineIndices";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";
import { useLineSpanStore } from "aarc-core/models/stores/saveDerived/slice/lineSpanStore";
import { useCvsFrameStore } from "aarc-core/models/stores/cvsFrameStore";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { collectPointInfo, getStaPalette } from "../staStyle/collect";
import { getStaStyleForPoint } from "../staStyle/cascadeRuntime";
import { StaCanvasExecutor } from "../staStyle/adapters";
import { defaultStaStyle } from "../staStyle/defaultStaStyle";
import { StaLineColorSide, StaPaint, StaPaintResolver, StaPalette, StaPointInfo, StaRenderFrameContext } from "../staStyle/types";

/**
 * 站点在某线路上的相邻 span 下标。
 * - 站点索引严格位于某 span 内部（fromIdx < idx < toIdx）→ 该 span 为唯一相邻 span
 * - 站点索引位于 span 边界（idx === fromIdx 或 idx === toIdx）→ 前后两个 span 均为相邻 span
 * - 线路端点 → 只有一个相邻 span
 *
 * @returns 站点不在该线路上（且线路有 span 结构）返回 undefined；
 *   否则返回相邻 span 下标数组（线路无 span 结构或站点无相邻 span 时为空数组，表示整线粒度）
 */
function staAdjacentSpanIdxs(line: Line, ptId: number): number[] | undefined {
    const flattened = useLineSpanStore().getFlattenedLine(line.id)
    if (!flattened || flattened.spans.length === 0)
        return []
    const indices = ptInLineIndices(ptId, line)
    if (indices.length === 0) return undefined
    const idx = indices[0]
    const adjacentSpanIdxs: number[] = []
    flattened.spans.forEach((span, spanIdx) => {
        if (idx >= span.fromIdx && idx <= span.toIdx)
            adjacentSpanIdxs.push(spanIdx)
    })
    return adjacentSpanIdxs
}

/**
 * 站点相对某线路是否"全淡化"：相邻 span 全部淡化（无 span 结构时按整线淡化状态）。
 * 与 getStaColorFromSpan 的判定同源（共享 staAdjacentSpanIdxs）。
 *
 * @returns 站点不在该线路上则返回 undefined
 */
export function getStaDownplayedFromSpan(line: Line, ptId: number): boolean | undefined {
    const adjacentSpanIdxs = staAdjacentSpanIdxs(line, ptId)
    if (adjacentSpanIdxs === undefined) return undefined
    const lineStateStore = useLineStateStore()
    if (adjacentSpanIdxs.length === 0)
        return lineStateStore.isLineDownplayed(line.id) ?? false
    return adjacentSpanIdxs.every(spanIdx => lineStateStore.isSpanDownplayed(line.id, spanIdx))
}

/**
 * 根据站点所在线路的 span 淡化状态，计算车站圆圈应使用的描边颜色。
 *
 * 策略：站点所有相邻 span 都淡化时，站点才使用淡化色；
 * 否则使用未淡化 span 的实际颜色（通常为线路基础色）。
 * 相邻 span 的判定见 staAdjacentSpanIdxs。
 *
 * @param line - 站点所属的线路（同线路族时应取主线/父线）
 * @param ptId - 站点控制点 ID
 * @returns 实际描边颜色；若站点不在该线路上则返回 undefined
 */
export function getStaColorFromSpan(line: Line, ptId: number): string | undefined {
    const adjacentSpanIdxs = staAdjacentSpanIdxs(line, ptId)
    if (adjacentSpanIdxs === undefined) return undefined
    const lineStateStore = useLineStateStore()
    if (adjacentSpanIdxs.length === 0)
        return lineStateStore.getLineActualColor(line)

    // 策略：所有相邻 span 都淡化，站点才淡化
    const notDownplayedSpanIdx = adjacentSpanIdxs.find(
        spanIdx => !lineStateStore.isSpanDownplayed(line.id, spanIdx)
    )
    if (notDownplayedSpanIdx !== undefined)
        return lineStateStore.getSpanActualColor(line.id, notDownplayedSpanIdx)

    return lineStateStore.getSpanActualColor(line.id, adjacentSpanIdxs[0])
}

/**
 * 站点在某线路指定侧（prev=点序列索引更小的一侧 / next=索引更大的一侧，
 * 与 relatedLines[].tangent 同向）的相邻 span 下标：
 * prev 侧取覆盖 idx-1→idx 段的 span，next 侧取覆盖 idx→idx+1 段的 span。
 *
 * @returns 站点不在该线路上（或线路无 span 结构）返回 undefined；该侧无 span（线路端点）返回 -1
 */
function staSideSpanIdx(line: Line, ptId: number, side: StaLineColorSide): number | undefined {
    const flattened = useLineSpanStore().getFlattenedLine(line.id)
    if (!flattened || flattened.spans.length === 0)
        return undefined
    const indices = ptInLineIndices(ptId, line)
    if (indices.length === 0) return undefined
    const idx = indices[0]
    return flattened.spans.findIndex(s =>
        side === 'prev'
            ? s.fromIdx < idx && idx <= s.toIdx
            : s.fromIdx <= idx && idx < s.toIdx)
}

/**
 * 站点在某线路指定侧的描边色：取该侧相邻 span 的实际色（随淡化逐帧变化）。
 * 该侧无 span（线路端点）或线路无 span 结构时回退常规点级决议（getStaColorFromSpan）。
 *
 * @returns 站点不在该线路上则返回 undefined
 */
export function getStaColorFromSpanSide(line: Line, ptId: number, side: StaLineColorSide): string | undefined {
    const spanIdx = staSideSpanIdx(line, ptId, side)
    if (spanIdx === undefined || spanIdx < 0)
        return getStaColorFromSpan(line, ptId)
    return useLineStateStore().getSpanActualColor(line.id, spanIdx)
}

/**
 * 站点在某线路指定侧是否淡化：该侧相邻 span 的淡化状态。
 * 缺侧/无 span 结构时回退常规点级判定（getStaDownplayedFromSpan）。
 *
 * @returns 站点不在该线路上则返回 undefined
 */
export function getStaDownplayedFromSpanSide(line: Line, ptId: number, side: StaLineColorSide): boolean | undefined {
    const spanIdx = staSideSpanIdx(line, ptId, side)
    if (spanIdx === undefined || spanIdx < 0)
        return getStaDownplayedFromSpan(line, ptId)
    return useLineStateStore().isSpanDownplayed(line.id, spanIdx)
}

export const usePointCvsWorker = defineStore('pointCvsWorker', ()=>{
    const saveStore = useSaveStore();
    const lineStateStore = useLineStateStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const cs = useConfigStore();
    const snapStore = useSnapStore()
    const cvsFrameStore = useCvsFrameStore()
    const editorLocalConfigStore = useEditorLocalConfigStore()
    const renderOptionsStore = useRenderOptionsStore()
    const staFobThrsBase = 0.000001
    let staFobViewRectArea = 0
    function ensureStaFobViewRectArea(){
        if(staFobViewRectArea > 0)
            return
        const viewRect = cvsFrameStore.getViewRectSideLengths()
        staFobViewRectArea = viewRect[0] * viewRect[1]
    }
    function staShouldSimplify():boolean{
        if(renderOptionsStore.exporting)
            return false
        ensureStaFobViewRectArea()
        if(!staFobViewRectArea)
            return false
        const ratio = (cs.config.ptStaSize * 2) / staFobViewRectArea
        const thrs = staFobThrsBase * (Number(editorLocalConfigStore.staFob) || 1)
        return ratio < thrs
    }
    // 同帧内缓存 getStaColorFromSpan 结果，避免同一线路+同一点的重复计算
    let staColorCache:Map<string, string|undefined>|undefined
    function getCachedStaColorFromSpan(line:Line, ptId:number):string|undefined{
        if(!staColorCache)
            staColorCache = new Map()
        const key = `${line.id}|${ptId}`
        if(staColorCache.has(key))
            return staColorCache.get(key)
        const res = getStaColorFromSpan(line, ptId)
        staColorCache.set(key, res)
        return res
    }
    function renderAllPoints(ctx:CvsContext, onlyVisiblePts?:boolean, noOmit?:boolean){
        if(!saveStore.save)
            return
        staColorCache = new Map()
        const viewRect = cvsFrameStore.getViewRectSideLengths()
        staFobViewRectArea = viewRect[0] * viewRect[1]
        const allPts = saveStore.save.points
        //帧级不变量整帧复用一次：palette/style/executor 不再逐点重建
        const frameCtx = createPointFrameCtx(ctx)
        for(const pt of allPts){
            renderPoint(ctx, pt, {active:false, staOnly:onlyVisiblePts, noOmit}, frameCtx)
        }
    }
    function renderLinePoints(ctx:CvsContext, line:Line){
        const ptIds = line.pts
        if(ptIds && ptIds.length>0){
            const pts = saveStore.save?.points.filter(p=>ptIds.includes(p.id))
            pts?.forEach(p=>renderPoint(ctx, p, {}))
        }
    }
    function renderSomePoints(ctx:CvsContext, pts:Iterable<ControlPoint>, activeId:number){
        for(const pt of pts){
            renderPoint(ctx, pt, {active: activeId == pt.id})
        }
    }
    function renderPointById(ctx:CvsContext, ptId:number, active:boolean = false){
        const pt = saveStore.getPtById(ptId)
        if(pt)
            renderPoint(ctx, pt, {active})
    }
    function renderPoint(ctx:CvsContext, pt:ControlPoint, options:PointRenderOptions, frameCtx?:PointFrameCtx){
        const pos = pt.pos;
        const { active=false, staOnly, noOmit } = options
        if(!noOmit && checkOmittable(pos)){
            return
        }
        const relatedLines = saveStore.getLinesByPt(pt.id)
        if(relatedLines.length>0 && relatedLines.every(x=>saveStore.isLineTypeWithoutSta(x.type)))
            pt.sta = ControlPointSta.plain //自动设置车站类型
        const staType = pt.sta
        if(staType !== ControlPointSta.sta && staOnly){
            return
        }
        // FOB 简化由宿主负责（docs/diy-sta-style/README.md 4.1）：帧级状态不进样式，样式不感知。
        // 判定在全量收集之前：FOB 只需要尺寸，不为每个点支付 collectPointInfo 开销
        const fob = !active && staShouldSimplify()
        if(fob){
            if(staType === ControlPointSta.sta){
                const arcRadius = cs.config.ptStaSize * saveStore.getLinesDecidedPtSize(pt.id)
                ctx.beginPath()
                ctx.fillStyle = cs.config.ptStaFillColor
                ctx.arc(pos[0], pos[1], arcRadius, 0, 2*Math.PI)
                ctx.fill()
            }
            return
        }
        const info = collectPointInfo(pt, active)
        const fx = frameCtx ?? createPointFrameCtx(ctx)
        fx.infoHolder.info = info
        //逐点级联决议（2026-11-10 批次 B，leveled-chains §5）：点链 → 归属线/组链 →
        //全局链（含传染前置），memo 命中时一次 Map 查找 + 一次接线（廉价属性写）
        const style = getStaStyleForPoint(pt)
        //约束 4：样式对 ctx 的状态修改隔离在 save/restore 内（执行适配器直画路径）；
        //内置 default 是可信的逐行移植（移植前本就无隔离），免除每点 save/restore
        const isolate = style !== defaultStaStyle
        if(isolate)
            ctx.save()
        try{
            style.drawPoint(info, fx.canvas, fx.frame)
        }finally{
            if(isolate)
                ctx.restore()
        }
    }
    /**
     * 帧级渲染上下文：frame/palette 整帧不变，executor 也复用——
     * resolver 经 infoHolder 读取当前点（drawPoint 同步调用，逐点换 info 安全）。
     * 样式不再是帧级量：级联后逐点决议（renderPoint 内 getStaStyleForPoint）。
     * 未传入时由 renderPoint 自建（renderSomePoints/renderPointById 等散点路径）。
     */
    interface PointFrameCtx {
        frame: StaRenderFrameContext
        canvas: StaCanvasExecutor
        infoHolder: { info: StaPointInfo | undefined }
    }
    function createPointFrameCtx(ctx: CvsContext): PointFrameCtx {
        const palette = getStaPalette()
        const frame: StaRenderFrameContext = {
            exporting: renderOptionsStore.exporting,
            transparentMode: false,
            palette
        }
        const infoHolder: PointFrameCtx['infoHolder'] = { info: undefined }
        const canvas = new StaCanvasExecutor(ctx, paint => resolvePointPaint(paint, infoHolder.info, palette))
        return { frame, canvas, infoHolder }
    }
    /** 点级颜色引用解析：line ref 按该点相邻 span 逐帧决议（语义同原 getCachedStaColorFromSpan 直查）；
     *  line ref 带 atPt 时按指定点位置决议（与团级 atPt 同一语义，见 createClusterPaintResolver）；
     *  line ref 带 side 时按该侧相邻 span 单独决议（缺侧时回退常规决议，见 getStaColorFromSpanSide）；
     *  该线不经过当前点时回退整线实际色（对齐团级 createClusterPaintResolver 的无成员点回退） */
    function resolvePointPaint(paint:StaPaint, info:StaPointInfo|undefined, palette:StaPalette):string{
        if(typeof paint === 'string')
            return paint
        if(paint.$colorRef === 'palette')
            return palette[paint.key]
        const ptId = paint.atPt ?? info?.id ?? -1
        const line = saveStore.getLineById(paint.lineId)
        const resolved = line
            ? (paint.side
                ? getStaColorFromSpanSide(line, ptId, paint.side)
                : getCachedStaColorFromSpan(line, ptId))
            : undefined
        return resolved
            ?? info?.relatedLines.find(l=>l.id===paint.lineId)?.color.base
            ?? (line ? lineStateStore.getLineActualColor(line) : undefined)
            ?? palette.mark
    }
    function createPointPaintResolver(info:StaPointInfo, palette:StaPalette):StaPaintResolver{
        return (paint:StaPaint)=>resolvePointPaint(paint, info, palette)
    }
    function renderInterPtSnapTargets(ctx:CvsContext){
        const targets = snapStore.snapInterPtTargets
        for(const pt of targets?.snapToPts || []){
            renderPoint(ctx, pt, {})
        }
        for(const t of targets?.snapPoss || []){
            ctx.beginPath()
            ctx.arc(...t, 6, 0, 2*Math.PI)
            ctx.fillStyle = 'white'
            ctx.fill()
            ctx.beginPath()
            ctx.arc(...t, 4, 0, 2*Math.PI)
            ctx.fillStyle = '#008080'
            ctx.fill()
        }
        if(targets?.matched){
            ctx.beginPath()
            ctx.arc(...targets.matched, 6, 0, 2*Math.PI)
            ctx.fillStyle = 'white'
            ctx.fill()
            ctx.beginPath()
            ctx.arc(...targets.matched, 4, 0, 2*Math.PI)
            ctx.fillStyle = '#f00080'
            ctx.fill()
        }
    }
    function checkOmittable(pos:Coord){
        const radius = cs.config.ptStaSize * 3
        const { cvsWidth, cvsHeight } = saveStore
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        if((pos[0] + radius)/cvsWidth < left)
            return true
        if((pos[0] - radius)/cvsWidth > right)
            return true
        if((pos[1] + radius)/cvsHeight < top)
            return true
        if((pos[1] - radius)/cvsHeight > bottom)
            return true
        return false
    }
    return { renderAllPoints, renderLinePoints, renderSomePoints, renderPoint, renderPointById, renderInterPtSnapTargets,
        //样式 lab 实战场景收集用（staStyle/sceneCollect.ts）
        createPointPaintResolver }
})

export interface PointRenderOptions{
    active?:boolean
    staOnly?:boolean
    noOmit?:boolean
}