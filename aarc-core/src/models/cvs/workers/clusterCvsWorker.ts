// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint, ControlPointDir, ControlPointLink, ControlPointLinkType, Line } from "aarc-core/models/save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { Coord } from "aarc-core/models/coord";
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { useFreePtDirectionStore } from "aarc-core/models/stores/saveDerived/freePtDirectionStore";
import { clusterToPolyAngle, clusterToPolyMinimumArea, clusterToPolyVert, clusterToPolyInc } from "aarc-core/utils/clusterUtils/clusterPolyAngle";
import { isZero } from "aarc-core/utils/sgn";
import { isRing } from "aarc-core/utils/lineUtils/isRing";
import { useCvsBlocksControlStore } from "../common/cvs";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";
import { collectClusterInfo, getStaPalette, lineBaseColor } from "../staStyle/collect";
import { mergeLeveledStaStyleParams } from "../staStyle/owner";
import { getStaCascadeUnits, getStaStyleSpread, staCascadeEntriesMeta, wiredStaStyleChain, getStaCascadeFrameSig } from "../staStyle/cascadeRuntime";
import { resolveStaChainParams } from "../staStyle/chain";
import { StaCanvasRecorder, replayStaInstructions } from "../staStyle/adapters";
import { ClusterDownplayRule, StaPaint, StaPaintResolver, StaPalette, StaRenderFrameContext, StaInstruction } from "../staStyle/types";
import { getStaColorFromSpan, getStaDownplayedFromSpan, getStaColorFromSpanSide, getStaDownplayedFromSpanSide } from "./pointCvsWorker";
import { useColorProcStore } from "aarc-core/models/stores/utils/colorProcStore";
import { hasTimeSpanRecorder, recordTimeSpan } from "aarc-core/utils/timeUtils/timeSpanClock";
import { timestampMS } from "aarc-core/utils/timeUtils/timestamp";

/**
 * 团级颜色引用解析（docs/diy-sta-style/README.md 第 3 节"颜色引用解析规则"）：
 * - palette ref：直取 palette 值；团级淡化决议成立则应用 colorProcDownplay.convert，
 *   决议按 ref 声明的 clusterRule（缺省 'all'）对全体成员点聚合
 * - line ref：团内属于该线的成员点逐点按点级规则（getStaColorFromSpan 同源的
 *   getStaDownplayedFromSpan）判定后按 clusterRule 聚合；'none' 恒未淡化基础色；
 *   团内无该线成员点时回退整线实际色
 * - line ref 带 atPt：命中团内该成员点时按该点位置做点级决议（clusterRule 不参与），
 *   供"团内空间差异化淡化"样式使用；atPt 非团成员/不在该线上时回退上述聚合路径
 * - line ref 带 side：逐成员点取该侧相邻 span 单独判定/取色（getStaColorFromSpanSide
 *   同源，缺侧回退常规决议）后按 clusterRule 聚合，供"交界处两侧淡化状态不同"的
 *   方向差异化渲染；可与 atPt 叠加（此时按 atPt 点的该侧 span 做点级决议）
 * 模块级导出以便单测直接断言聚合规则。
 */
export function createClusterPaintResolver(pts:ControlPoint[], palette:StaPalette):StaPaintResolver{
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    const lineStateStore = useLineStateStore()
    const colorProc = useColorProcStore()
    /** 成员点的站点级淡化判定：过点线路全部在该点全淡化才算淡化（无线路点不算） */
    const isPtDownplayed = (pt:ControlPoint):boolean=>{
        const lines = saveStore.getLinesByPt(pt.id)
        if(lines.length===0)
            return false
        return lines.every(l=>getStaDownplayedFromSpan(l, pt.id) === true)
    }
    const clusterDownplayed = (rule:ClusterDownplayRule = 'all'):boolean=>{
        if(rule === 'none' || pts.length === 0)
            return false
        const flags = pts.map(isPtDownplayed)
        return rule === 'any' ? flags.some(Boolean) : flags.every(Boolean)
    }
    return (paint:StaPaint)=>{
        if(typeof paint === 'string')
            return paint
        if(paint.$colorRef === 'palette'){
            const v = palette[paint.key]
            return clusterDownplayed(paint.clusterRule) ? colorProc.colorProcDownplay.convert(v) : v
        }
        const rule = paint.clusterRule ?? 'all'
        const side = paint.side
        const line = saveStore.getLineById(paint.lineId)
        if(!line)
            return palette.exchange
        const ptColor = (ptId:number)=>
            side ? getStaColorFromSpanSide(line, ptId, side) : getStaColorFromSpan(line, ptId)
        if(paint.atPt !== undefined){
            const atPt = pts.find(p => p.id === paint.atPt)
            const c = atPt ? ptColor(atPt.id) : undefined
            if(c !== undefined)
                return c
            //atPt 非团成员或不在该线路上：回退常规团级聚合（含无成员点回退整线实际色）
        }
        if(rule === 'none')
            return lineBaseColor(line, cs)
        let anyDown = false, allDown = true, found = false
        let firstColor:string|undefined, firstDownColor:string|undefined, firstAliveColor:string|undefined
        for(const pt of pts){
            const d = side
                ? getStaDownplayedFromSpanSide(line, pt.id, side)
                : getStaDownplayedFromSpan(line, pt.id)
            if(d === undefined)
                continue
            found = true
            const c = ptColor(pt.id)
            firstColor ??= c
            if(d){
                anyDown = true
                firstDownColor ??= c
            }else{
                allDown = false
                firstAliveColor ??= c
            }
        }
        if(!found)
            return lineStateStore.getLineActualColor(line)
        if(rule === 'any')
            return (anyDown ? firstDownColor : firstColor) ?? lineBaseColor(line, cs)
        return (allDown ? firstDownColor : firstAliveColor) ?? lineBaseColor(line, cs)
    }
}

/** 单个团的槽位录制结果（链接标记槽始终录制，回放按 linkMark 参数门控；
 *  top 顶层标记槽 2026-10-31 起在链接 core 之后回放） */
interface ClusterRecording{
    carpet:StaInstruction[]
    body:StaInstruction[]
    core:StaInstruction[]
    linkMark:StaInstruction[]
    top:StaInstruction[]
}
interface ClusterPoly{
    coords:Coord[]
    maxStaSize:number
    ill:boolean
    isFromLink?:boolean
    /** 点的包围盒 [minX, minY, maxX, maxY]（不含线宽 padding），供逐帧视口剔除 */
    bbox:[number,number,number,number]
    /** 成员点原始引用，供逐团收集 StaClusterInfo */
    pts:ControlPoint[]
    /** 槽位录制缓存：随 poly 对象挂在签名缓存生命周期上（poly 缓存命中时录制一并复用，
     *  但签名变化时由 getClustersRenderingData 统一作废）；palette/transparentMode/exporting
     *  变化时由 ensureClusterRecordings 整体重录 */
    rec?:ClusterRecording
}
export const useClusterCvsWorker = defineStore('clusterCvsWorker', ()=>{
    const staClusterStore = useStaClusterStore()
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    const freePtDirectionStore = useFreePtDirectionStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const renderOptionsStore = useRenderOptionsStore()
    const clusterPolyCache = new Map<string, ClusterPoly>()

    // 全量渲染数据缓存：仅当签名（所有 cluster 点的渲染信息 + 所有 pointLink 及其非 dot 端点的
    // 渲染信息）变化时重建。视角移动时签名不变，逐帧只做 O(cluster数) 的视口剔除，不再遍历点和拼接缓存 key。
    let polysCache: ClusterPoly[] = []
    let sigBuf: (number|string)[] = []
    let sigLen = -1

    /** 全量渲染数据：skipViewFilter=true 时跳过视口剔除（自定义工具数据快照用——
     *  快照新鲜度走 epoch 方案，视角移动不 bump，必须拿到全量团数据） */
    function getClustersRenderingData(skipViewFilter = false){
        const perfOn = hasTimeSpanRecorder()
        const tSig0 = perfOn ? timestampMS() : 0
        const clusters = staClusterStore.getStaClusters() || []
        const links = saveStore.save?.pointLinks
        const sig = signatureChanged(clusters, links)
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-签名比对', perfOn ? timestampMS() - tSig0 : 0)
        }
        if(sig.changed){
            const tBuild0 = perfOn ? timestampMS() : 0
            polysCache = buildAllPolys()
            // 录制失效局部化（2026-11 性能，perfLab 定位：编辑帧全图重录 ~300ms
            // 是"编辑慢"主因，而编辑通常只触及个别团）：签名失配可归因到具体点时，
            // 只作废"成员含变更点"的团的录制——未受影响团经 clusterPolyCache 按
            // 成员键命中带回原 poly 对象（含原 rec），其录制输入（签名覆盖全部）
            // 未变、指纹段亦未变，重录产物逐字节相同，保留即像素级一致。结构变化
            // （长度不一致，条目位移使归因不可靠）保守全量作废。
            if(sig.structural){
                for(const p of polysCache)
                    p.rec = undefined
            }
            else{
                for(const p of polysCache){
                    if(p.pts.some(pt => sig.changedPtIds.has(pt.id)))
                        p.rec = undefined
                }
            }
            if(hasTimeSpanRecorder()){
                recordTimeSpan('集群-构建', perfOn ? timestampMS() - tBuild0 : 0)
            }
        }
        if(renderOptionsStore.exporting || skipViewFilter){
            return polysCache
        }
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        // 未初始化/无 block 时不应省略任何 cluster
        if(left > right || top > bottom)
            return polysCache
        const tFilter0 = perfOn ? timestampMS() : 0
        const filtered = polysCache.filter(p=>!isPolyOutsideView(p, left, right, top, bottom))
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-剔除', perfOn ? timestampMS() - tFilter0 : 0)
        }
        return filtered
    }

    /** 点在线路内首次出现位置的前后邻点 id（与 collect.ts 切线计算同源：indexOf 首次出现；
     *  环线闭合点的 prev 绕回尾部邻点） */
    function lineNeighborIds(line:Line, ptId:number):[number, number]{
        const idx = line.pts.indexOf(ptId)
        let prev = idx > 0 ? line.pts[idx-1] : -1
        if(prev === -1 && idx === 0 && isRing(line))
            prev = line.pts[line.pts.length - 2]
        const next = idx >= 0 && idx < line.pts.length - 1 ? line.pts[idx+1] : -1
        return [prev, next]
    }

    /**
     * 将每个 cluster 点的完整渲染信息、所有 pointLink 的内容、以及非 dot 链接端点的
     * 完整渲染信息写入可复用的签名缓冲区，与上一帧逐位比较。
     * 返回 { changed, changedPtIds, structural }：
     * - changedPtIds：签名段失配的点 id 集合（渲染帧编辑局部化的失效依据——
     *   签名覆盖录制的全部输入（点字段/过点线属性/邻点几何），签名段未变的点
     *   其所在团的录制输入必然未变；邻点几何在本点签名内，邻点变化时两侧都失配；
     *   链接端点经 link 段的 putPt 归因，覆盖链接团（成员即端点））；
     * - structural：签名长度与上帧不一致（首帧/增删点/增删团/增删链接等结构
     *   变化）——条目位移使逐点归因不可靠，调用方须保守全量作废。
     * “完整渲染信息” = collectPointInfo 的全部输入：id/pos/dir/sta/free/size/nameP/name/
     * nameS/staNumber + 每条过点线路的 id/type/locked/parent/width/nameShort/基础色 +
     * 线内前后邻点的 id/pos/dir/free
     * （邻点位置是 free 团多边形方向的输入；邻点的 pos/dir/free 共同决定 formal 路径
     * 上的相邻顶点，即切线方向的输入；nameP 与其衍生的 nameNormal 直接进录制输入）。
     * 端点数据必须入签名：伪集群与 cluster 型链接的多边形由端点坐标决定，而端点未必属于
     * 真实 cluster，缺了会导致移动端点时缓存不失效。严格相等比较（数值与颜色字符串），无哈希碰撞风险。
     */
    function signatureChanged(clusters:ControlPoint[][], links:ControlPointLink[]|undefined){
        let i = 0
        let changed = false
        const changedPtIds = new Set<number>()
        const put = (v:number|string)=>{
            if(sigBuf[i] !== v)
                changed = true
            sigBuf[i] = v
            i++
        }
        const putPt = (pt:ControlPoint|undefined, ptId:number)=>{
            //局部归因：本点签名段内的失配记入 changedPtIds（段外结构位的失配
            //由 structural 长度检查兜保守全量）
            let ptChanged = false
            const putF = (v:number|string)=>{
                if(sigBuf[i] !== v)
                    ptChanged = true
                sigBuf[i] = v
                i++
            }
            putF(ptId)
            if(!pt){
                putF(-1) //点缺失哨兵
                if(ptChanged)
                    changedPtIds.add(ptId)
                changed = changed || ptChanged
                return
            }
            putF(1)
            putF(pt.pos[0])
            putF(pt.pos[1])
            putF(pt.dir ?? -1)
            putF(pt.sta ?? -1)
            putF(pt.free ? 1 : 0)
            putF(saveStore.getLinesDecidedPtSize(pt.id))
            //站名相对位置（nameP 及其衍生 nameNormal 是录制输入）；有无标记区分
            //"未设置"与 [0,0]，值缺省时以 0 占位（含义由前一标记位给出）
            putF(pt.nameP ? 1 : 0)
            putF(pt.nameP?.[0] ?? 0)
            putF(pt.nameP?.[1] ?? 0)
            //站名/副站名：录制输入（info.name/nameS，自定义样式自绘站名用）；
            //与 staNumber 同以空串占位"未设置"
            putF(pt.name ?? '')
            putF(pt.nameS ?? '')
            const lines = saveStore.getLinesByPt(pt.id)
            putF(lines.length)
            for(const l of lines){
                putF(l.id)
                putF(l.type)
                putF(l.locked ? 1 : 0)
                putF(l.parent ?? -1)
                //线宽倍率：是录制输入（relatedLines[].width），缺省与 1 语义相同但仍入签名
                putF(l.width ?? -1)
                //车站编号（按线路）：录制输入（relatedLines[].staNumber）
                putF(pt.staNumberPerLine?.[l.id] ?? '')
                putF(pt.runningDirPerLine?.[l.id] ?? -1)
                //线路简称：录制输入（relatedLines[].nameShort）
                putF(l.nameShort ?? '')
                //基础色已解析 colorPre：预设色定义变化也会体现为字符串变化
                putF(lineBaseColor(l, cs))
                const [prevId, nextId] = lineNeighborIds(l, pt.id)
                putF(prevId)
                putF(nextId)
                const prev = prevId >= 0 ? saveStore.getPtById(prevId) : undefined
                const next = nextId >= 0 ? saveStore.getPtById(nextId) : undefined
                //邻点的 pos/dir/free 都是 formal 路径（切线方向）的输入，缺一则
                //邻点改方向/自由化而位置不变时录制过期命中
                putF(prev?.pos[0] ?? 0)
                putF(prev?.pos[1] ?? 0)
                putF(prev?.dir ?? -1)
                putF(prev?.free ? 1 : 0)
                putF(next?.pos[0] ?? 0)
                putF(next?.pos[1] ?? 0)
                putF(next?.dir ?? -1)
                putF(next?.free ? 1 : 0)
            }
            if(ptChanged)
                changedPtIds.add(ptId)
            changed = changed || ptChanged
        }
        put(clusters.length)
        for(const c of clusters){
            put(c.length)
            for(const pt of c)
                putPt(pt, pt.id)
        }
        put(links?.length ?? 0)
        if(links){
            for(const l of links){
                put(l.pts[0])
                put(l.pts[1])
                put(l.type)
                // dot 连接不产生任何 cluster 多边形（伪集群与 cluster 型链接都排除它），端点数据无需入签名
                if(l.type === ControlPointLinkType.dot)
                    continue
                // 伪集群与 cluster 型链接的多边形与录制由端点信息决定，但端点未必属于真实
                // cluster，必须把端点的完整渲染信息写入签名，否则端点侧变化时缓存不失效
                for(const ptId of l.pts)
                    putPt(saveStore.getPtById(ptId), ptId)
            }
        }
        const structural = i !== sigLen
        if(structural)
            changed = true
        sigLen = i
        return { changed, changedPtIds, structural }
    }

    function buildAllPolys(){
        //团级渲染单元全集（真实团 + 伪集群 + 链接团）由级联运行时统一收集
        //（2026-11-10 批次 B：传染洪泛与本函数同源同序，团前置按数组位置对齐）
        const { body, link } = getStaCascadeUnits()
        const polys = clustersToPolys(body)
        const polysByLink = clustersToPolys(link, 'asIs')
        polysByLink.forEach(p=>p.isFromLink=true)
        polys.push(...polysByLink)
        return polys
    }

    function getClusterOmitPadding(maxStaSize:number){
        // carpet 层绘制宽度最大：(ptStaSize + ptStaLineWidth) * size * 2
        const maxLineWidth = (cs.config.ptStaSize + cs.config.ptStaLineWidth) * maxStaSize * 2
        return maxLineWidth / 2
    }
    function isPolyOutsideView(p:ClusterPoly, left:number, right:number, top:number, bottom:number){
        const { cvsWidth, cvsHeight } = saveStore
        const padding = getClusterOmitPadding(p.maxStaSize)
        const [minX, minY, maxX, maxY] = p.bbox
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

    function renderClusters(ctx:CvsContext, data:ClusterPoly[],
        renderLayer:'carpet'|'body'|'core'|'top', transparentMode?:boolean, linkMark?:boolean
    ){
        const perfTotalOn = hasTimeSpanRecorder()
        const tTotal0 = perfTotalOn ? timestampMS() : 0
        //层序协议留在宿主：槽位各自一 pass，链接层插在槽位之间，top 槽在链接 core 之后
        //（docs/diy-sta-style/README.md 2.1）
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ensureClusterRecordings(!!transparentMode)
        //palette 每帧读取（颜色引用逐帧解析）；resolver 的 line ref 分支对 default 样式休眠
        const palette = getStaPalette()
        const perfOn = hasTimeSpanRecorder()
        const tReplay0 = perfOn ? timestampMS() : 0
        for(const p of data){
            if(!p.rec)
                continue
            const resolve = createClusterPaintResolver(p.pts, palette)
            const slot = renderLayer === 'carpet' ? p.rec.carpet : renderLayer === 'body' ? p.rec.body
                : renderLayer === 'core' ? p.rec.core : p.rec.top
            replayStaInstructions(slot, ctx, resolve)
            if(renderLayer === 'core' && linkMark)
                replayStaInstructions(p.rec.linkMark, ctx, resolve)
        }
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-回放', perfOn ? timestampMS() - tReplay0 : 0)
            recordTimeSpan('集群-renderClusters', perfTotalOn ? timestampMS() - tTotal0 : 0)
        }
    }
    // 录制指纹：palette（bg 挖空色与各尺寸以烘焙值进录制）+ transparentMode + exporting
    // + 逐团级联链 id 与 recVersion（2026-11-10 批次 B，leveled-chains §5：样式切换/
    //   沙箱样式录制异步到达/任一级链变化导致逐团合并链变化，均须重录）
    // + 逐团链各级样式的全局决议参数与全部成员点的单元级参数（2026-11，diy-style-params：
    //   二者都是团级录制的输入——全局值直接参与决议，点级覆盖经 info.pts[i].styleParams
    //   被脚本读取——变化须整体重录；几何签名不含参数，故在此指纹承担。
    //   2026-11-10 批次 A2：成员单元值改为分层预合并值（点 ?? 归属线 ?? 归属组，
    //   mergeLeveledStaStyleParams），线/组参数变化同样经此失配重录——漏了即
    //   "改线路参数不重绘"灵异 bug。2026-12-07：取消按 'cluster' 类别的认领过滤
    //   （参数恒参与合并），与 collectClusterInfo 送入团录制的成员参数表同口径）。
    // + 逐团合并条目元数据（key/spread/scopeAllowsCluster，批次 B：任一级链的
    //   scopes/spread 变化改变合并链组成或条目的 cluster 候选资格，须整体重录——
    //   与既有 staStyleChainScopes 同策略）。
    // 前两者变化影响录制内容；几何变化经 signatureChanged 重建 polysCache
    // （并统一作废旧 rec）触发重录。
    let recFingerprint = ''

    // ===== 指纹分段缓存（大地图性能：实测全图 16k 点时指纹构建 ~50ms × 每帧 4 趟）=====
    // 参数段（全图点数级 JSON）以帧签名（cascadeRuntime.getStaCascadeFrameSig，
    // 每帧由 prepareStaCascadeFrame 重算，含全图 staStyleParams 引用）为缓存键：
    // 字段相等 ⟺ 自上次构建以来全部级联输入未变 → 复用字符串；变化帧才重建。
    // 链决议参数段/条目元数据段按 clusterEntries 引用 + recVersion 缓存。
    let fpParamsSegCache = ''
    let fpParamsSegFor: ReturnType<typeof getStaCascadeFrameSig> = undefined
    let fpStylesSegCache = ''
    let fpStylesSegFor: { entries: unknown, versions: string } | undefined
    let fpEntriesSegCache = ''
    let fpEntriesSegFor: unknown = undefined

    /** 逐团参数指纹段：帧签名一致即复用缓存的 JSON 字符串 */
    function clusterRecParamsSeg(): string {
        const sig = getStaCascadeFrameSig()
        if (fpParamsSegFor && sig
            && fpParamsSegFor.h1 === sig.h1 && fpParamsSegFor.h2 === sig.h2
            && fpParamsSegFor.pts === sig.pts && fpParamsSegFor.lines === sig.lines
            && fpParamsSegFor.groups === sig.groups && fpParamsSegFor.links === sig.links
            && fpParamsSegFor.reg === sig.reg)
            return fpParamsSegCache
        fpParamsSegFor = sig
        const perfOn = hasTimeSpanRecorder()
        const tJson0 = perfOn ? timestampMS() : 0
        fpParamsSegCache = JSON.stringify(polysCache.map(p => p.pts.map(pt => mergeLeveledStaStyleParams(pt))))
        if (perfOn){
            recordTimeSpan('集群-指纹json', timestampMS() - tJson0)
        }
        return fpParamsSegCache
    }

    function ensureClusterRecordings(transparentMode:boolean){
        const exporting = renderOptionsStore.exporting
        const palette = getStaPalette()
        const perfOn = hasTimeSpanRecorder()
        const tSpread0 = perfOn ? timestampMS() : 0
        //逐团级联决议（§4.3 合并链 + §4.4 感染前置）：与 polysCache 按位置对齐
        //（buildAllPolys 与洪泛同源同序，见 getStaCascadeUnits）
        const spread = getStaStyleSpread()
        const styles = spread.clusterEntries.map(e => wiredStaStyleChain(e))
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-决议', perfOn ? timestampMS() - tSpread0 : 0)
        }
        const tFp0 = perfOn ? timestampMS() : 0
        const styleVersions = styles.map(s => s.id + ':' + (s.recVersion ?? 0)).join(',')
        //链决议参数段：按 clusterEntries 引用 + 各链 recVersion 缓存（沙箱录制
        //经 recVersion 失配，链实例按条目数组身份 memo，引用可读）
        if(!fpStylesSegFor || fpStylesSegFor.entries !== spread.clusterEntries
            || fpStylesSegFor.versions !== styleVersions){
            fpStylesSegFor = { entries: spread.clusterEntries, versions: styleVersions }
            fpStylesSegCache = JSON.stringify(styles.map(s => resolveStaChainParams(s)))
        }
        //条目元数据段：按 clusterEntries 引用缓存
        if(fpEntriesSegFor !== spread.clusterEntries){
            fpEntriesSegFor = spread.clusterEntries
            fpEntriesSegCache = JSON.stringify(spread.clusterEntries.map(staCascadeEntriesMeta))
        }
        const fp = JSON.stringify(palette) + '|' + transparentMode + '|' + exporting
            + '|' + styleVersions
            + '|' + fpStylesSegCache
            + '|' + clusterRecParamsSeg()
            + '|' + fpEntriesSegCache
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-录制指纹', perfOn ? timestampMS() - tFp0 : 0)
        }
        if(fp === recFingerprint && polysCache.every(p=>p.rec))
            return
        //指纹未变而有个别团缺录制（编辑帧的局部失效路径）：只补录缺失团——
        //指纹覆盖录制的全部非几何输入（palette/样式/参数/条目），未变即重录
        //产物逐字节相同，跳过保留团是像素级一致的。指纹变了则全量重录（覆写）。
        const fullReRecord = fp !== recFingerprint
        recFingerprint = fp
        const tRec0 = perfOn ? timestampMS() : 0
        const frame: StaRenderFrameContext = { exporting, transparentMode, palette }
        for(let i = 0; i < polysCache.length; i++){
            const p = polysCache[i]
            if(!fullReRecord && p.rec)
                continue
            const info = collectClusterInfo(p.pts, p.coords, p.maxStaSize, p.bbox, p.ill, p.isFromLink ?? false)
            const carpet = new StaCanvasRecorder()
            const body = new StaCanvasRecorder()
            const core = new StaCanvasRecorder()
            const linkMark = new StaCanvasRecorder()
            const top = new StaCanvasRecorder()
            //接线是共享实例上的易失状态：逐团录制前即时重接（其他团的链可能共用
            //同一样式实例而接线不同，批量预接会被后接者覆盖）
            wiredStaStyleChain(spread.clusterEntries[i]).drawCluster(info, { carpet, body, core, linkMark, top }, frame)
            p.rec = { carpet: carpet.instructions, body: body.instructions, core: core.instructions, linkMark: linkMark.instructions, top: top.instructions }
        }
        if(hasTimeSpanRecorder()){
            recordTimeSpan('集群-录制重录', perfOn ? timestampMS() - tRec0 : 0)
        }
    }

    /**
     * 计算两个单位方向的角平分线方向（归一化）。
     * 当两方向反向（和接近零向量）时返回 undefined，避免退化。
     */
    function bisectorDir(u: Coord | undefined, v: Coord | undefined): Coord | undefined {
        if (!u || !v) return undefined
        const sum: Coord = [u[0] + v[0], u[1] + v[1]]
        const len = Math.hypot(sum[0], sum[1])
        if (isZero(len)) return undefined
        return [sum[0] / len, sum[1] / len]
    }

    function clustersToPolys(clusters:ControlPoint[][], asIs?:'asIs'):ClusterPoly[]{
        const polys:ClusterPoly[] = []
        clusters.forEach(c=>{
            const sizes = c.map(x=>saveStore.getLinesDecidedPtSize(x.id))
            if(sizes.length==0)
                return
            let poly:Coord[] = []
            const maxStaSize = Math.max(...sizes)
            const cacheKey = getClusterPolyCacheKey(c, asIs)
            const cached = clusterPolyCache.get(cacheKey)
            if(cached){
                polys.push(cached)
                return
            }
            if(asIs){
                poly = c.map(x=>x.pos)
            }
            else if(c.some(x=>x.free)){
                if(c.length === 2){
                    // 两点 cluster 特殊处理：不做最佳方向计算，直接用两点连线方向。
                    // 沿连线方向的 OBB 垂直宽度为 0，形成连接两点的窄矩形（线条）。
                    // 两点重合时 dir 为零向量，clusterToPolyAngle 回退轴对齐，退化为点（按圆形绘制）
                    const dir:Coord = [c[1].pos[0]-c[0].pos[0], c[1].pos[1]-c[0].pos[1]]
                    poly = clusterToPolyAngle(c, dir).poly
                }
                else{
                    const directions = c
                        .filter(x=>x.free)
                        .flatMap(x => {
                            const info = freePtDirectionStore.getPtDirectionInfo(x.id)
                            if (!info) return []
                            const bisector = bisectorDir(info.prev?.dir, info.next?.dir)
                            return bisector ? [...info.all, bisector] : [...info.all]
                        })
                    const best = directions.length > 0
                        ? clusterToPolyMinimumArea(c, directions)
                        : clusterToPolyVert(c)
                    poly = best.poly
                }
            }
            else{
                const vertCount = c.filter(x=>x.dir===ControlPointDir.vertical).length
                const incCount = c.filter(x=>x.dir===ControlPointDir.incline).length
                if(incCount===0){
                    const polyVert = clusterToPolyVert(c)
                    poly = polyVert.poly
                }
                else if(vertCount===0){
                    const polyInc = clusterToPolyInc(c)
                    poly = polyInc.poly
                }
                else{
                    const polyVert = clusterToPolyVert(c)
                    const polyInc = clusterToPolyInc(c)
                    if(polyInc.area < polyVert.area){
                        poly = polyInc.poly
                    }else{
                        poly = polyVert.poly
                    }
                }
            }
            const polyData:ClusterPoly = {
                coords:poly,
                maxStaSize,
                ill:isIllPosedPoly(poly),
                bbox:ptsBBox(c),
                pts:c
            }
            clusterPolyCache.set(cacheKey, polyData)
            polys.push(polyData)
        })
        return polys
    }
    function ptsBBox(c:ControlPoint[]):[number,number,number,number]{
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        for(const pt of c){
            const [x, y] = pt.pos
            if(x < minX) minX = x
            if(x > maxX) maxX = x
            if(y < minY) minY = y
            if(y > maxY) maxY = y
        }
        return [minX, minY, maxX, maxY]
    }
    function getClusterPolyCacheKey(c:ControlPoint[], asIs?:'asIs'){
        const parts = c.map(pt => {
            let k = `${pt.id}:${pt.pos[0]},${pt.pos[1]}:${pt.dir ?? ''}:${pt.free ? 1 : 0}:${saveStore.getLinesDecidedPtSize(pt.id)}`
            // free 团的多边形方向依赖线内邻点位置（freePtDirectionStore），必须入 key，
            // 否则邻点移动而成员点不动时缓存过期命中（signatureChanged 已同步纳入邻点位置）
            if(pt.free)
                k += ':' + freePtNeighborsKey(pt.id)
            return k
        })
        return `${parts.join('|')}|${asIs ?? ''}`
    }
    /** free 点在各过点线路内前后邻点的位置串（与签名缓冲区的邻点取值同源） */
    function freePtNeighborsKey(ptId:number){
        const parts:string[] = []
        for(const l of saveStore.getLinesByPt(ptId)){
            const [prevId, nextId] = lineNeighborIds(l, ptId)
            for(const nid of [prevId, nextId]){
                const n = nid >= 0 ? saveStore.getPtById(nid) : undefined
                parts.push(n ? `${n.pos[0]},${n.pos[1]}` : '')
            }
        }
        return parts.join(';')
    }
    function isIllPosedPoly(poly:Coord[]){
        if(poly.length!=4)
            return false
        const xs = poly.map(x=>x[0])
        const ys = poly.map(x=>x[1])
        const xmin = Math.min(...xs)
        const xmax = Math.max(...xs)
        const ymin = Math.min(...ys)
        const ymax = Math.max(...ys)
        if(isZero(xmax-xmin) && isZero(ymax-ymin)){
            return true
        }
        return false
    }
    return {
        getClustersRenderingData,
        renderClusters,
        /** 测试钩子：当前 polysCache 的录制保有统计（局部化失效的验证用，生产不调用） */
        clusterRecStatsForTest(){
            return {
                total: polysCache.length,
                recorded: polysCache.filter(p => !!p.rec).length,
                /** 各团录制槽引用（测试据此对比编辑前后对象身份，验证保留/重建） */
                recRefs: polysCache.map(p => p.rec),
            }
        },
    }
})
