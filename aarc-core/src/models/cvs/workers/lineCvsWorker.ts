// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * SVG 导出兼容说明：
 * 
 * 本文件内有多个 `buildPath` 变量，仅在 svgcanvas（SVG 导出）模式下创建和使用。
 * 
 * 背景：svgcanvas 的 stroke() 不会创建新的 <path> 元素，而是修改当前元素的样式。
 * 当线路有多层样式（multi-layer line style）时，strokeStyledLine 会对同一条路径
 * 调用多次 stroke()，导致后一层覆盖前一层的样式，最终 SVG 只显示最后一层。
 * 
 * 解决方案：在 strokeStyledLine 中，每次 stroke() 前调用 pathBuilder 回调，
 * 重新 beginPath() 并重建路径，确保每层样式都有自己的独立 <path> 元素。
 * 
 * 性能考虑：buildPath 仅在检测到 svgcanvas 上下文时才创建；正常 Canvas 渲染时
 * 为 undefined，完全保持原有行为，不增加任何开销。
 * 
 * 涉及位置：
 * - 简化模式（ignoreStyleAndSpan）
 * - Carpet 渲染
 * - renderAllSpansBase（逐 span）
 * - renderAllSpansStyle（按组聚合）
 * - 旧版 doRender（选中点局部）
 */

import { useSaveStore } from "../../stores/saveStore";
import { ControlPoint, Line, LineType } from "../../save";
import { Coord, FormalPt } from "../../coord";
import { useEnvStore } from "aarc-core/models/stores/envStore";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useFormalizedLineStore, SpanRenderInfo, FormalizedLine } from "aarc-core/models/stores/saveDerived/formalizedLineStore";
import { defineStore } from "pinia";
import { ptInLineIndices } from "aarc-core/utils/lineUtils/ptInLineIndices";
import { getByIndexInRing, isRing } from "aarc-core/utils/lineUtils/isRing";
import { buildLinePathGeometry, GetTurnRadiusOf } from "aarc-core/utils/lineUtils/buildLinePathGeometry";
import { CvsContext } from "../common/cvsContext";
import { useCvsBlocksControlStore } from "../common/cvs";
import { LineStrokeTarget, strokeStyledLine } from "../common/strokeStyledLine";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";
import { useColorProcStore } from "aarc-core/models/stores/utils/colorProcStore";
import { LineStyle } from "aarc-core/models/save";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { useCvsFrameStore } from "aarc-core/models/stores/cvsFrameStore";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { formalize } from "aarc-core/utils/lineUtils/formalize";
import { buildLineGradient, resolveLineGradient, resolveSpanStrokeColor, LineGradientResolution } from "aarc-core/utils/lineUtils/lineGradient";

type LineRenderType = 'both'|'body'|'carpet'

/** 诊断用：同一问题只 warn 一次，避免逐帧刷屏 */
const lineRenderDiagWarned = new Set<string>()
function diagWarnOnce(key:string, ...args:unknown[]){
    if(lineRenderDiagWarned.has(key)) return
    lineRenderDiagWarned.add(key)
    console.warn(...args)
}
/**
 * 诊断：会导致"线不可见但可点击"的颜色异常（缺失/全透明）。
 * 非法字符串颜色无法在无 DOM 环境探测（canvas 会静默忽略赋值、继承上次状态），不在此列。
 */
function diagColorProblem(c:unknown): string|undefined {
    if(c===undefined || c===null || c==='') return `缺失(${String(c)})`
    if(typeof c!=='string') return undefined // 渐变对象等，跳过
    if(/^#[0-9a-fA-F]{4}$/.test(c) && c[4]==='0') return '全透明(alpha=0)'
    if(/^#[0-9a-fA-F]{8}$/.test(c) && c.slice(7)==='00') return '全透明(alpha=0)'
    const m = /^rgba?\(([^)]+)\)$/i.exec(c.replace(/\s/g,''))
    if(m){
        const parts = m[1].split(',')
        if(parts.length===4 && parseFloat(parts[3])===0) return '全透明(alpha=0)'
    }
    return undefined
}
/** 诊断：会导致整线不可见的样式异常（noBase 跳过了 base，style 层又无可画内容） */
function diagStyleProblem(s:LineStyle|undefined): string|undefined {
    if(!s || !s.noBase) return undefined
    if(!s.layers || s.layers.length===0)
        return 'noBase=true且layers为空：base被跳过、无style层可画，整线不可见'
    if(s.layers.every(l => (l.opacity!==undefined && l.opacity<=0) || (l.width!==undefined && l.width<=0)))
        return 'noBase=true且所有layer的opacity<=0或width<=0：base被跳过、style层全不可见，整线不可见'
    return undefined
}

/** 兼容旧引用：转角半径入口（ctx 版，见 buildLinePathGeometry） */
export type { GetTurnRadiusOf } from "aarc-core/utils/lineUtils/buildLinePathGeometry"

/**
 * renderLine 整线路径的 formalize 缓存（2026-11 性能，perfLab 定位：长线地铁图
 * 每帧全量 formalize 是线路步 ~0.4ms/条 的主因）。formalize 是纯函数，输入 =
 * 控制点序列（line.pts 引用/长度 + 每点的 id/pos 值/dir/free——pos 读值而非
 * 仅引用，与 clusterCvsWorker.signatureChanged 同口径，原位改坐标也能检出）；
 * 键逐帧自校验，命中复用上帧结果数组（下游只读：今日每帧重算后同一数组本就
 * 写入 formalizedLineStore 供点击检测，即事实上只读）。仅整线渲染使用；局部
 * 线段路径（renderSegsAroundActivePt）不经过本缓存。
 */
const formalizeRenderCache = new Map<number, { sig: unknown[], value: FormalPt[] }>()
function formalizeCached(line: Line, pts: ControlPoint[]): FormalPt[] {
    const sig: unknown[] = [line.pts, line.pts?.length ?? -1]
    for (const p of pts) {
        sig.push(p.id, p.pos[0], p.pos[1], p.dir ?? -1, p.free ? 1 : 0)
    }
    const hit = formalizeRenderCache.get(line.id)
    if (hit) {
        const s = hit.sig
        if (s.length === sig.length) {
            let i = 0
            while (i < s.length && s[i] === sig[i])
                i++
            if (i === s.length)
                return hit.value
        }
    }
    const value = formalize(pts)
    formalizeRenderCache.set(line.id, { sig, value })
    return value
}

/**
 * 将一组 formalized 线路点连接成 canvas 路径。
 *
 * 几何构造委托给 buildLinePathGeometry（与采样功能同源）：
 * - 相邻两段直线的转角处，用圆角（arc）代替尖角；
 * - 直线部分只画到“切点”（sok），圆角部分用切点-顶点-切点三点画弧；
 * - 环线从头部切点开始，末尾画回该切点平滑闭合。
 *
 * 本函数只负责“走一遍图元序列”：moveTo 到首图元起点后逐个 appendTo，
 * 不识别图元种类；新转角/新几何在 buildLinePathGeometry 的注册表处扩展。
 */
export function linkPts(
    ctx:CvsContext,
    formalPts:FormalPt[],
    lineInfo:Line,
    getTurnRadiusOf:GetTurnRadiusOf,
    simplify?: boolean
){
    // 点数不足时无法形成线段，直接返回
    if(formalPts.length<=1){
        return;
    }
    const prims = buildLinePathGeometry(formalPts, lineInfo,
        getTurnRadiusOf, { simplify })
    if(prims.length === 0)
        return
    ctx.moveTo(...prims[0].start())
    for(const p of prims){
        p.appendTo(ctx)
    }
}

export const useLineCvsWorker = defineStore('lineCvsWorker', ()=>{
    const saveStore = useSaveStore();
    const lineStateStore = useLineStateStore()

    const envStore = useEnvStore();
    const formalizedLineStore = useFormalizedLineStore()
    const cs = useConfigStore();
    const colorProc = useColorProcStore()
    const cvsFrameStore = useCvsFrameStore()
    const editorLocalConfigStore = useEditorLocalConfigStore()
    const renderOptionsStore = useRenderOptionsStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()

    const lineFobThrsBase = 0.000001

    function lineShouldSimplify(): boolean {
        if (renderOptionsStore.exporting) return false
        const viewRect = cvsFrameStore.getViewRectSideLengths()
        const viewRectArea = viewRect[0] * viewRect[1]
        if (!viewRectArea) return false
        const ratio = cs.config.lineTurnAreaRadius / viewRectArea
        const thrs = lineFobThrsBase * (Number(editorLocalConfigStore.lineFob) || 1)
        return ratio < thrs
    }
    function getLineOmitPadding(line:Line[]){
        const maxLineWidth = Math.max(...line.map(l => (l.width || 1) * cs.config.lineWidth))
        return cs.config.lineTurnAreaRadius + maxLineWidth + cs.config.lineCarpetWiden
    }
    function checkOmittableLine(minX:number, maxX:number, minY:number, maxY:number, line:Line[]){
        const { cvsWidth, cvsHeight } = saveStore
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        const padding = getLineOmitPadding(line)
        if((maxX + padding)/cvsWidth < left)
            return true
        if((minX - padding)/cvsWidth > right)
            return true
        if((maxY + padding)/cvsHeight < top)
            return true
        if((minY - padding)/cvsHeight > bottom)
            return true
        return false
    }
    function renderAllLines(ctx:CvsContext, ltype?:LineType, rtype?:LineRenderType){
        if(!saveStore.save){
            return
        }
        ctx.lineJoin = 'round'
        const lines = saveStore.linesSortedByZIndex;
        for(const line of lines){
            if(line.parent){ //TODO:确保parent要么falsy，要么指向一个存在的线路，不能有dangling情况
                // 诊断：parent异常的线会被当作"支线"跳过、又不属于任何family，永不渲染（不可见）；
                // 但点击检测缓存可能由缩略图等路径回填，表现为"可点中但看不见"
                if(line.parent === line.id){
                    diagWarnOnce(`self-parent-${line.id}`,
                        `[线路渲染诊断] 线路(id=${line.id})的parent指向自身，将被跳过渲染（不可见）`)
                }else if(!saveStore.getLineById(line.parent)){
                    diagWarnOnce(`dangling-parent-${line.id}`,
                        `[线路渲染诊断] 线路(id=${line.id})的parent(${line.parent})悬空（目标线路不存在），将被跳过渲染（不可见）`)
                }else{
                    // parent链成环：环上所有线都被跳过渲染
                    const seen = new Set<number>([line.id])
                    let cur:number|undefined = line.parent
                    while(cur!==undefined){
                        if(seen.has(cur)){
                            diagWarnOnce(`parent-cycle-${line.id}`,
                                `[线路渲染诊断] 线路(id=${line.id})的parent链成环（回到线路id=${cur}），环上线路均将被跳过渲染（不可见）`)
                            break
                        }
                        seen.add(cur)
                        cur = saveStore.getLineById(cur)?.parent
                    }
                }
                continue
            }
            if(ltype !== undefined){
                if(ltype != line.type)
                    continue
            }
            let toRender = [line]
            const children = saveStore.getLinesByParent(line.id)
            if(children)
                toRender.push(...children)
            renderLine(ctx, toRender, rtype)
        }
    }
    /**
     * 渲染某个线路（可选择“及其支线”）
     * @param ctx 
     * @param line 线路（单个或数组，如果是数组，应为x线路及其支线（x和parent设为x.id的线路））
     * @param rtype 渲染类型（地毯/本体）
     * @param writeCache 是否把 formalPts 写入/驱逐共享缓存（formalizedLineStore）。
     * 共享缓存只应由主画布整帧渲染维护（点击检测以它为准，须与主画布像素一致）；
     * active 画布的局部渲染传 false——只画不写，否则在主画布渲染被抑制（如协作远程调度）
     * 期间会把新几何写进缓存，造成"看不见的位置能点中"
     * @returns 
     */
    function renderLine(ctx:CvsContext, line:Line|Line[], rtype?:LineRenderType, writeCache:boolean = true){
        if(!(line instanceof Array)){
            line = [line]
        }
        if(line.length===0)
            return
        
        // 先用原始控制点算包围盒，在 formalize 之前做省略判定，
        // 避免视野外线路每帧都 formalize 的固定开销
        // （formal中间点可能略微超出控制点包围盒，由 checkOmittableLine 的 padding 兜底）
        const ptsOfLines:ControlPoint[][] = []
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        for(const l of line){
            const pts = saveStore.getPtsByIds(l.pts)
            if(pts.length<=1){
                // 点数不足（含控制点id悬空）无法渲染：与下方省略路径对称，
                // 驱逐整个family的formalPts缓存，避免残留旧缓存导致"未渲染但可点中"的幽灵线
                if(writeCache){
                    for(const l2 of line)
                        formalizedLineStore.setLinesFormalPts(l2.id, undefined)
                }
                return;
            }
            ptsOfLines.push(pts)
            for(const p of pts){
                const [x, y] = p.pos
                if(x < minX) minX = x
                if(x > maxX) maxX = x
                if(y < minY) minY = y
                if(y > maxY) maxY = y
            }
        }

        // 填充地形或导出时不能省略，避免内容缺失
        const isFilledTerrain = line.some(l => l.isFilled && l.type === LineType.terrain)
        if(!isFilledTerrain && !renderOptionsStore.exporting && checkOmittableLine(minX, maxX, minY, maxY, line)){
            // 省略时清掉formalPts缓存：点击判定不会命中过期数据，缩略图渲染会按需重新formalize
            if(writeCache){
                for(const l of line)
                    formalizedLineStore.setLinesFormalPts(l.id, undefined)
            }
            return
        }

        // formalize 结果先放本地供绘制使用；写缓存是独立动作（见 writeCache 说明）。
        // 整线路径经 formalizeCached（帧内自校验缓存，命中跳过纯函数重算——
        // 缓存数组下游只读，语义与今日每帧重算一致）
        const formalPtsOfLines:FormalPt[][] = []
        for(let i=0;i<line.length;i++){
            const formalPts = formalizeCached(line[i], ptsOfLines[i])
            formalPtsOfLines.push(formalPts)
            if(writeCache)
                formalizedLineStore.setLinesFormalPts(line[i].id, formalPts)
        }

        // 诊断：从此刻起缓存已写入，之后任何静默失败都会留下"可点击但不可见"的幽灵线
        for(let i=0;i<line.length;i++){
            const formalPts = formalPtsOfLines[i]
            let nanIdx = -1
            for(let j=0;j<formalPts.length;j++){
                const pos = formalPts[j].pos
                if(!Number.isFinite(pos[0]) || !Number.isFinite(pos[1])){ nanIdx=j; break }
            }
            if(nanIdx>=0){
                diagWarnOnce(`nan-${line[i].id}`,
                    `[线路渲染诊断] 线路(id=${line[i].id})的formalPts[${nanIdx}]含非有限坐标(${formalPts[nanIdx].pos})：canvas会静默跳过相关路径段（不报错），导致线（部分）不可见；通常由重合控制点导致转角矫正(formalize/illPosedSegJustify)数值异常`)
            }
            const fp0 = formalPts[0]?.pos
            if(fp0 && formalPts.every(p=>p.pos[0]===fp0[0] && p.pos[1]===fp0[1])){
                diagWarnOnce(`coincident-${line[i].id}`,
                    `[线路渲染诊断] 线路(id=${line[i].id})的所有formal点重合于(${fp0[0]}, ${fp0[1]})：路径长度为零，默认butt端帽下完全不可见，但缓存已写入（可在该位置点击命中）；请检查控制点坐标是否损坏为重合`)
            }
        }

        const includeCarpet = !rtype || rtype == 'carpet' || rtype == 'both'
        const includeBody = !rtype || rtype == 'body' || rtype == 'both'

        // 简化模式：无视样式和分段，整线统一绘制
        if(editorLocalConfigStore.ignoreStyleAndSpan || lineShouldSimplify()){
            for(let i=0;i<line.length;i++){
                const l = line[i]
                const formalPts = formalPtsOfLines[i]
                const gradient = resolveLineGradient(l, formalPts,
                    saveStore.save?.lines, x => lineStateStore.getLineActualColor(x),
                    (x, ptId, approach, selfLineId) => lineStateStore.getJunctionPtColor(x.id, ptId, approach, selfLineId))
                const buildPath = () => {
                    ctx.beginPath()
                    linkPts(ctx, formalPts, l, cs.getTurnRadiusOfCtx, lineShouldSimplify())
                }
                buildPath()
                doRender(ctx, l, undefined, undefined, 'both', 'base', gradient, buildPath)
            }
            return
        }

        // 收集所有 line（含 children）的所有 spans，carpet 与 body 共用同一份
        // （carpet 也按 span 拆分绘制，保证切片接缝处与本体几何一致）
        const allSpanInfos: SpanRenderInfo[] = []
        if(includeCarpet || includeBody){
            for(let i=0;i<line.length;i++){
                allSpanInfos.push(...formalizedLineStore.collectSpanRenderInfos(line[i], undefined, formalPtsOfLines[i]))
            }
            // 诊断：span切分为空 → carpet与body均无可绘制内容 → 整线不可见，但缓存已写入（可点击）
            if(allSpanInfos.length===0){
                diagWarnOnce(`spans-empty-${line[0].id}`,
                    `[线路渲染诊断] 线路family(主线id=${line[0].id}，共${line.length}条)的span切分为空（collectSpanRenderInfos未产出任何span）：carpet与body均不会绘制 → 整线不可见，但formalPts缓存已写入（仍可点击命中）。请检查这些线路的styleSlices/timeSlices是否残留非法数据`)
            }
        }

        // 1. Carpet 按 span 拆分绘制（span 几何与本体一致，cap 也取本体 base 层的
        //    lineCapWithDefault），使切片接缝落在拐角处时 carpet 与本体形成相同折角，
        //    而不是整线绘制时的圆角
        if(includeCarpet){
            for(let i=0;i<line.length;i++){
                const l = line[i]
                if(l.isFilled && l.type===LineType.terrain){
                    // 填充地形本体是 fill，无 span 接缝问题：carpet 维持整线描边
                    const formalPts = formalPtsOfLines[i]
                    const buildPath = () => {
                        ctx.beginPath()
                        linkPts(ctx, formalPts, l, cs.getTurnRadiusOfCtx, lineShouldSimplify())
                    }
                    buildPath()
                    doRender(ctx, l, undefined, undefined, 'carpet', undefined, undefined, buildPath)
                }
            }
            renderCarpetSpans(ctx, allSpanInfos.filter(info =>
                !(info.line.isFilled && info.line.type===LineType.terrain)))
        }

        // 2. Body 按 span 拆分渲染
        // 统一先画 base 再画 style，避免不同 line 之间的 base/style 覆盖问题（如支线分叉处）
        if(includeBody){
            renderAllSpansBase(ctx, allSpanInfos)
            renderAllSpansStyle(ctx, allSpanInfos)
        }
    }
    function renderSegsAroundActivePt(ctx:CvsContext)
        :{relatedPts:Iterable<ControlPoint>, formalizedSegs:FormalizedLine[]}
    {
        const activeId = envStore.activePt?.id;
        if(!activeId)
            return{relatedPts:[],formalizedSegs:[]};
        const searchRes:{formalizePtIds:number[], trimLeft:boolean, trimRight:boolean, line:Line}[] = []
        saveStore.save?.lines.forEach(line=>{
            const indices = ptInLineIndices(activeId, line)
            if(indices.length==0)
                return;
            indices.forEach(idx=>{
                const maxIdx = line.pts.length-1
                const formalizePtIds:number[] = []
                let trimLeft = false; let trimRight = false;
                if(isRing(line)){
                    const pm3 = getByIndexInRing(line, idx-3)
                    if(pm3){formalizePtIds.push(pm3);trimLeft = true}
                    const pm2 = getByIndexInRing(line, idx-2)
                    if(pm2){formalizePtIds.push(pm2)}
                    const pm1 = getByIndexInRing(line, idx-1)
                    if(pm1){formalizePtIds.push(pm1)}
                    formalizePtIds.push(line.pts[idx]);
                    const pa1 = getByIndexInRing(line, idx+1)
                    if(pa1){formalizePtIds.push(pa1)}
                    const pa2 = getByIndexInRing(line, idx+2)
                    if(pa2){formalizePtIds.push(pa2)}
                    const pa3 = getByIndexInRing(line, idx+3)
                    if(pa3){formalizePtIds.push(pa3);trimRight = true}
                }else{
                    if(idx-3>=0){formalizePtIds.push(line.pts[idx-3]); trimLeft = true}
                    if(idx-2>=0){formalizePtIds.push(line.pts[idx-2])}
                    if(idx-1>=0){formalizePtIds.push(line.pts[idx-1])}
                    formalizePtIds.push(line.pts[idx]);
                    if(idx+1<=maxIdx){formalizePtIds.push(line.pts[idx+1])}
                    if(idx+2<=maxIdx){formalizePtIds.push(line.pts[idx+2])}
                    if(idx+3<=maxIdx){formalizePtIds.push(line.pts[idx+3]); trimRight = true}
                }
                searchRes.push({formalizePtIds, trimLeft, trimRight, line})
            })
        })
        const relatedPts:Set<ControlPoint> = new Set()
        const formalizedSegs:FormalizedLine[] = []
        searchRes.forEach(res=>{
            // 得到区间首个点（肯定是靠近线路起点的）在线路中的索引，使formalize算出正确的afterIdxEqv
            const firstPt = res.formalizePtIds.at(0)
            if(firstPt === undefined) return 
            const line = res.line
            const firstPtInLineIdx = line.pts.indexOf(firstPt)
            if(firstPtInLineIdx == -1) return
            const fpts = saveStore.getPtsByIds(res.formalizePtIds)
            const formalized = formalize(fpts, firstPtInLineIdx)
            if(res.trimLeft && formalized.length>0){
                let leftIdx = formalized[0].afterIdxEqv
                const trimCount = formalized.findIndex(x=>x.afterIdxEqv!==leftIdx)
                formalized.splice(0, trimCount)
                fpts.shift()
            }
            if(res.trimRight && formalized.length>1){
                let rightIdx = formalized[formalized.length-2].afterIdxEqv
                const trimFrom = formalized.findIndex(x=>x.afterIdxEqv===rightIdx)
                formalized.splice(trimFrom+1)
                fpts.pop()
            }
            fpts.forEach(pt=>relatedPts.add(pt))
            formalizedSegs.push({lineId:line.id, pts:formalized})
            const buildPath = () => {
                ctx.beginPath()
                linkPts(ctx, formalized, line, cs.getTurnRadiusOfCtx, lineShouldSimplify())
            }
            buildPath()
            const enforceLineWidth = line.isFilled ? 1 : undefined
            // 局部线段仍使用整线解析的渐变（CanvasGradient 为设备坐标系对象，对局部 path 同样适用）
            const wholeFormalPts = formalizedLineStore.getLinesFormalPts(line.id)
            const gradient = resolveLineGradient(line, wholeFormalPts,
                saveStore.save?.lines, x => lineStateStore.getLineActualColor(x),
                (x, ptId, approach, selfLineId) => lineStateStore.getJunctionPtColor(x.id, ptId, approach, selfLineId))
            doRender(ctx, line, true, enforceLineWidth, undefined, undefined, gradient, buildPath)
        })
        formalizedLineStore.setLocalFormalSegs(formalizedSegs)
        return {
            relatedPts,
            formalizedSegs
        }
    }
    interface SpanRenderOptions {
        color?: string
        downplayed?: boolean
        style?: LineStyle
        styleId?: number
        strokeTarget?: LineStrokeTarget
        gradient?: LineGradientResolution
    }

    /**
     * 新版渲染函数（渲染单个 span，carpet 部分除外）
     */
    function doRenderSpan(
        ctx: CvsContext,
        lineInfo: Line,
        options: SpanRenderOptions & { pathBuilder?: () => void }
    ) {
        const { color, downplayed, style, styleId, strokeTarget, gradient, pathBuilder } = options
        const lineDownplayed = downplayed ?? lineStateStore.isLineDownplayed(lineInfo.id) ?? false
        // 支线渐变色按整线解析（各 span 共用），优先于 span 级颜色覆盖；
        // span 被时间淡化时回退纯色（渐变轴无法表达沿路径的灰显边界，见 lineGradient.ts 决策注释）
        const lineColor = resolveSpanStrokeColor({
            gradient,
            color,
            fallbackColor: lineStateStore.getLineActualColor(lineInfo),
            downplayed: lineDownplayed,
            downplayedBy: lineStateStore.lineActualColors.get(lineInfo.id)?.downplayedBy
        })
        // 诊断：颜色缺失/全透明 → strokeStyle赋值被静默忽略（可能继承carpet刚设置的背景色）或直接透明，线不可见
        const colorProb = diagColorProblem(lineColor)
        if(colorProb){
            diagWarnOnce(`color-${lineInfo.id}`,
                `[线路渲染诊断] 线路(id=${lineInfo.id})的本体颜色${colorProb}：`, lineColor)
        }

        // 填充线路（如湖泊）；支线渐变不适用填充，回退主色
        if (lineInfo.isFilled && lineInfo.type === LineType.terrain) {
            ctx.fillStyle = typeof lineColor === 'string' ? lineColor : lineColor.fromColor
            ctx.fill()
            return
        }

        // 普通 stroke 线路
        const lineWidth = cs.config.lineWidth * (lineInfo.width || 1)
        ctx.lineJoin = 'round'

        const effectiveStyleId = styleId ?? lineInfo.style
        const itsStyle = style ?? saveStore.save?.lineStyles?.find(x => x.id === effectiveStyleId)
        // 诊断：样式异常（noBase + 空layers/全零layers）→ base被跳过、style无可画内容，整线不可见
        const styleProb = diagStyleProblem(itsStyle)
        if(styleProb){
            diagWarnOnce(`style-${lineInfo.id}-${itsStyle?.id}`,
                `[线路渲染诊断] 线路(id=${lineInfo.id})使用的样式(id=${itsStyle?.id})${styleProb}`)
        }

            const scale = ctx.getCurrentScale()
            const offset = ctx.getCurrentOffset()

            strokeStyledLine(ctx, {
                target: strokeTarget ?? 'both',
                scale,
                offset,
                lineStyle: itsStyle,
                lineWidthBase: lineWidth,
                baseCap: lineCapWithDefault(lineInfo),
                dynaColor: lineColor,
                bgColor: cs.config.bgColor,
                fixedColorConverter: (c) => {
                    if (lineDownplayed)
                        return colorProc.colorProcDownplay.convert(c)
                    return c
                },
                pathBuilder
            })
    }



    /**
     * 把连续的同线 span 分组。allSpanInfos 按 family 内 line 顺序收集，
     * 同一条线的 span 必然相邻；分组用于求折角接缝点（相邻 span 的共享端点）
     */
    function groupSpansByLine(infos: SpanRenderInfo[]): SpanRenderInfo[][] {
        const groups: SpanRenderInfo[][] = []
        for (const info of infos) {
            const last = groups.at(-1)
            if (last && last[0].line === info.line)
                last.push(info)
            else
                groups.push([info])
        }
        return groups
    }

    /**
     * 折角接缝点：同线相邻 span 的共享端点（含环线首尾的闭合接缝）。
     * span 之间是断笔（各自带 cap），折角外侧会露出楔形缺口，
     * 需要在这些点补圆盘（见 renderCarpetSpans / renderAllSpansBase）
     */
    function seamPoints(group: SpanRenderInfo[], ring: boolean): Coord[] {
        const res: Coord[] = []
        for (let i = 1; i < group.length; i++) {
            const pt = group[i].formalPts[0]?.pos
            if (pt)
                res.push(pt)
        }
        if (ring && group.length > 1) {
            const pt = group[0].formalPts[0]?.pos
            if (pt)
                res.push(pt)
        }
        return res
    }

    /**
     * 按 span 拆分绘制 carpet（与本体共用同一份 span 切分）：
     * span 内部拐角照旧为圆弧；span 两端 cap 取与本体 base 层相同的 lineCapWithDefault，
     * 使切片接缝落在拐角处时 carpet 与本体形成相同的折角，而不是整线绘制时的圆角。
     * 断笔折角外侧仍有楔形缺口，在每个接缝点补一个直径=carpet 宽度的圆盘填平
     */
    function renderCarpetSpans(ctx: CvsContext, infos: SpanRenderInfo[]) {
        for (const group of groupSpansByLine(infos)) {
            const l = group[0].line
            if (!(l.carpet ?? cs.config.lineCarpet))
                continue
            const carpetWiden = l.carpetWidth ?? cs.config.lineCarpetWiden
            const lineWidth = cs.config.lineWidth * (l.width || 1)
            const fullWidth = lineWidth + carpetWiden
            const opacity = l.carpetOpacity ?? cs.config.lineCarpetOpacity ?? 1
            ctx.lineJoin = 'round'
            ctx.lineCap = lineCapWithDefault(l)
            ctx.lineWidth = fullWidth
            ctx.strokeStyle = cs.config.bgColor
            ctx.fillStyle = cs.config.bgColor
            for (const info of group) {
                const buildPath = () => {
                    ctx.beginPath()
                    linkPts(ctx, info.formalPts, l, cs.getTurnRadiusOfCtx, lineShouldSimplify())
                }
                buildPath()
                const opacityOriginal = ctx.globalAlpha || 1
                ctx.globalAlpha = opacityOriginal * opacity
                ctx.stroke()
                ctx.globalAlpha = opacityOriginal
            }
            const opacityOriginal = ctx.globalAlpha || 1
            ctx.globalAlpha = opacityOriginal * opacity
            for (const pt of seamPoints(group, !!isRing(l))) {
                ctx.beginPath()
                ctx.arc(pt[0], pt[1], fullWidth / 2, 0, 2 * Math.PI)
                ctx.fill()
            }
            ctx.globalAlpha = opacityOriginal
        }
    }

    /**
     * 统一绘制所有 span 的 base（新版渲染函数的包装器）
     */
    function renderAllSpansBase(ctx: CvsContext, infos: SpanRenderInfo[]) {
        for (const group of groupSpansByLine(infos)) {
            for (let i = 0; i < group.length; i++) {
                const info = group[i]
                const buildPath = () => {
                    ctx.beginPath()
                    linkPts(ctx, info.formalPts, info.line, cs.getTurnRadiusOfCtx, lineShouldSimplify())
                }
                buildPath()
                doRenderSpan(ctx, info.line, {
                    color: info.color,
                    downplayed: info.downplayed,
                    style: info.style,
                    styleId: info.styleId,
                    strokeTarget: 'base',
                    gradient: info.gradient,
                    pathBuilder: buildPath
                })
                // 断笔折角补圆：与 carpet 同款。接缝圆颜色取 span 起点侧（本 span）的颜色；
                // base 被样式配置关闭（noBase）或填充地形时无断笔缺口，不补
                const effectiveStyleId = info.styleId ?? info.line.style
                const itsStyle = info.style || saveStore.save?.lineStyles?.find(x => x.id === effectiveStyleId)
                const filled = info.line.isFilled && info.line.type === LineType.terrain
                const seamStart = i > 0 || (i === 0 && group.length > 1 && !!isRing(info.line))
                if (filled || itsStyle?.noBase || !seamStart)
                    continue
                const pt = info.formalPts[0]?.pos
                if (!pt)
                    continue
                const lineWidth = cs.config.lineWidth * (info.line.width || 1)
                const lineColor = resolveSpanStrokeColor({
                    gradient: info.gradient,
                    color: info.color,
                    fallbackColor: lineStateStore.getLineActualColor(info.line),
                    downplayed: info.downplayed,
                    downplayedBy: lineStateStore.lineActualColors.get(info.line.id)?.downplayedBy
                })
                ctx.beginPath()
                ctx.arc(pt[0], pt[1], lineWidth / 2, 0, 2 * Math.PI)
                ctx.fillStyle = typeof lineColor === 'string'
                    ? lineColor
                    : buildLineGradient(ctx, lineColor, lineWidth)
                ctx.fill()
            }
        }
    }

    /**
     * 统一绘制所有 span 的 style（新版渲染函数的包装器）
     * 
     * 将样式相同的 span 聚集后批量渲染，减少 canvas 状态切换次数。
     * 
     * 分组依据：(styleId, line.width, color, downplayed, gradientKey)
     * 这五个参数决定了 strokeStyledLine 在 target='style' 时的全部视觉表现：
     * - styleId/style → lineStyle.layers 决定每层 lineWidth 倍率、opacity、strokeStyle、lineCap、dash、pattern
     * - line.width    → lineWidthBase，所有样式层宽度的计算基准
     * - color         → dynaColor，当 layer.colorMode === 'line' 时的线条颜色
     * - downplayed    → fixedColorConverter，当 layer.colorMode !== 'line' 时对固定颜色的淡化处理
     * - gradientKey   → 支线渐变色（colorMode === 'line' 层的 dynaColor），不同渐变的 span 不能合并
     * 
     * 同组的 span 具有完全相同的 canvas 渲染状态，因此可以把它们的路径累积到同一条
     * path 中（linkPts 内部使用 moveTo 开始每个 span，不会互相干扰），然后只需
     * 调用一次 doRenderSpan → strokeStyledLine 即可完成该组所有 span 的样式渲染。
     * 
     * scale 和 offset 来自 ctx 本身，同一次渲染中对所有 span 相同，无需参与分组。
     */
    function renderAllSpansStyle(ctx: CvsContext, infos: SpanRenderInfo[]) {
        // 按 (styleId, line.width, color, downplayed) 分组
        const groups = new Map<string, SpanRenderInfo[]>()
        for (const info of infos) {
            const effectiveStyleId = info.styleId ?? info.line.style
            const itsStyle = info.style || saveStore.save?.lineStyles?.find(x => x.id === effectiveStyleId)
            if (!itsStyle) continue

            const lineWidth = info.line.width || 1
            const key = `${itsStyle.id}|${lineWidth}|${info.color ?? ''}|${info.downplayed}|${info.gradientKey}`
            const existing = groups.get(key)
            if (existing) {
                existing.push(info)
            } else {
                groups.set(key, [info])
            }
        }

        for (const groupInfos of groups.values()) {
            const representative = groupInfos[0]
            const buildPath = () => {
                ctx.beginPath()
                for (const info of groupInfos) {
                    linkPts(ctx, info.formalPts, info.line, cs.getTurnRadiusOfCtx, lineShouldSimplify())
                }
            }
            buildPath()
            doRenderSpan(ctx, representative.line, {
                color: representative.color,
                downplayed: representative.downplayed,
                style: representative.style,
                styleId: representative.styleId,
                strokeTarget: 'style',
                gradient: representative.gradient,
                pathBuilder: buildPath
            })
        }
    }

    /** 
     * 旧版渲染函数（整条线，目前仅用于简化模式、填充地形 carpet 和选中点局部）
     */
    function doRender(
        ctx:CvsContext, lineInfo:Line, enforceNoFill?:boolean,
        enforceLineWidth?:number, type?:LineRenderType, strokeTarget?:LineStrokeTarget,
        gradient?:LineGradientResolution, pathBuilder?:()=>void
    ){
        const drawCarpet = (!type || type==='both' || type==='carpet') && (lineInfo.carpet ?? cs.config.lineCarpet)
        const drawBody = !type || type==='both' || type==='body'
        if(!lineInfo.isFilled || enforceNoFill || lineInfo.type!==LineType.terrain){
            const lineWidth = cs.config.lineWidth * (enforceLineWidth||lineInfo.width||1)
            ctx.lineJoin = 'round'
            ctx.lineCap = 'round'
            if(drawCarpet){
                if(pathBuilder) pathBuilder()
                const carpetWiden = lineInfo.carpetWidth ?? cs.config.lineCarpetWiden
                ctx.lineWidth = lineWidth+carpetWiden
                ctx.strokeStyle = cs.config.bgColor
                const opacityOriginal = ctx.globalAlpha || 1
                ctx.globalAlpha = opacityOriginal * (lineInfo.carpetOpacity ?? cs.config.lineCarpetOpacity ?? 1)
                ctx.stroke()
                ctx.globalAlpha = opacityOriginal
            }
            if(drawBody){
                const lineColor = gradient ?? lineStateStore.getLineActualColor(lineInfo)
                // 诊断：颜色缺失/全透明 → 线不可见但缓存已写入（可点击）
                const colorProb = diagColorProblem(lineColor)
                if(colorProb){
                    diagWarnOnce(`color-${lineInfo.id}`,
                        `[线路渲染诊断] 线路(id=${lineInfo.id})的本体颜色${colorProb}：`, lineColor)
                }
                const lineDownplayed = lineStateStore.isLineDownplayed(lineInfo.id)
                let styleId = lineInfo.style
                if(styleId == -1 && lineInfo.parent){
                    // -1 表示跟随主线路的样式
                    styleId = saveStore.getLineById(lineInfo.parent)?.style
                }
                const itsStyle = saveStore.save?.lineStyles?.find(x=>x.id===styleId)
                // 诊断：样式异常（noBase + 空layers/全零layers）→ 整线不可见
                const styleProb = diagStyleProblem(itsStyle)
                if(styleProb){
                    diagWarnOnce(`style-${lineInfo.id}-${itsStyle?.id}`,
                        `[线路渲染诊断] 线路(id=${lineInfo.id})使用的样式(id=${itsStyle?.id})${styleProb}`)
                }
                if(itsStyle){
                    const scale = ctx.getCurrentScale()
                    const offset = ctx.getCurrentOffset()
                    strokeStyledLine(ctx, {
                        target: strokeTarget,
                        scale,
                        offset,
                        lineStyle: itsStyle,
                        lineWidthBase: lineWidth,
                        baseCap: lineCapWithDefault(lineInfo),
                        dynaColor: lineColor,
                        bgColor: cs.config.bgColor,
                        fixedColorConverter: (c)=>{
                            if(lineDownplayed)
                                return colorProc.colorProcDownplay.convert(c)
                            return c
                        },
                        pathBuilder
                    })
                }else{
                    if(pathBuilder) pathBuilder()
                    ctx.lineWidth = lineWidth
                    ctx.strokeStyle = typeof lineColor === 'string'
                        ? lineColor
                        : buildLineGradient(ctx, lineColor, lineWidth)
                    ctx.stroke()
                }
            }
        }else{
            ctx.lineJoin = 'round'
            ctx.lineCap = 'round'
            if(drawCarpet){
                if(pathBuilder) pathBuilder()
                const carpetWiden = cs.config.lineWidth * 0.5
                ctx.lineWidth = carpetWiden
                ctx.strokeStyle = cs.config.bgColor
                const opacityOriginal = ctx.globalAlpha || 1
                ctx.globalAlpha = opacityOriginal * (lineInfo.carpetOpacity ?? cs.config.lineCarpetOpacity ?? 1)
                ctx.stroke()
                ctx.globalAlpha = opacityOriginal
            }
            if(drawBody){
                ctx.fillStyle = lineStateStore.getLineActualColor(lineInfo)
                ctx.fill()
            }
        }
    }

    function lineCapWithDefault(lineInfo: Line){
        return lineInfo.cap || (lineInfo.type == LineType.common ? 'butt' : 'round') // 线路默认用方头，地形默认用圆头
    }

    return { renderAllLines, renderLine, renderSegsAroundActivePt }
})