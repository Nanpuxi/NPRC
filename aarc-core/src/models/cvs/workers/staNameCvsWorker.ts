// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint } from "aarc-core/models/save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useStaNameMainRectStore, useStaNameRectStore } from "aarc-core/models/stores/saveDerived/staNameRectStore";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { coordAdd, coordTwinShrink } from "aarc-core/utils/coordUtils/coordMath";
import { drawText, resolveTextScale } from "aarc-core/utils/drawUtils/drawText";
import { sgn } from "aarc-core/utils/sgn";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { useCvsBlocksControlStore } from "../common/cvs";
import { Coord, SgnCoord } from "aarc-core/models/coord";
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore";
import { getClusterMaxSizePure } from "aarc-core/models/stores/saveDerived/staClusterStore.pure";
import { useCvsFrameStore } from "aarc-core/models/stores/cvsFrameStore";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { drawQuad, fillQuad } from "aarc-core/utils/drawUtils/drawRect";
import { sqrt2 } from "aarc-core/utils/consts";
import { getStaPtStyleMeta } from "../staStyle/cascadeRuntime";
import { hasTimeSpanRecorder, recordTimeSpan } from "aarc-core/utils/timeUtils/timeSpanClock";
import { timestampMS } from "aarc-core/utils/timeUtils/timestamp";

//糊弄阈值
const staNameFobThrsBase = 0.000001

//为 renderAllPtName 批量渲染站名时预计算的聚类信息，
//避免对每个站点重复执行 O(C×S) 的 cluster 扫描和尺寸最大值计算。
interface StaNamePrecomputed{
    //点 id 到其所属 cluster 的映射；未聚类的单点对应 undefined
    clusterForPt: Map<number, ControlPoint[] | undefined>
    //每个 cluster 内四种尺寸的最大值，以 cluster 数组引用作为 key
    clusterMaxSizes: Map<ControlPoint[], { ptSize:number, ptNameSize:number, ptNameSSize:number, ptNameSnapSize:number }>
}

export const useStaNameCvsWorker = defineStore('staNameCvsWorker', ()=>{
    const saveStore = useSaveStore()
    const staNameRectStore = useStaNameRectStore()
    const staNameMainRectStore = useStaNameMainRectStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const staClusterStore = useStaClusterStore()
    const editorLocalConfigStore = useEditorLocalConfigStore()
    const renderOptionsStore = useRenderOptionsStore()
    const cs = useConfigStore()
    const cvsFrameStore = useCvsFrameStore()
    let viewRectArea = 0
    /** perfLab 诊断：renderPtName 内 getStaPtStyleMeta 累计耗时（帧末经 recordTimeSpan 上报） */
    let metaQueryAcc = 0
    function renderAllPtName(ctx:CvsContext, needReportRectPts?:number[], noOmit?:boolean){
        if(!saveStore.save)
            return;
        const pts = saveStore.save.points;
        const viewRect = cvsFrameStore.getViewRectSideLengths()
        viewRectArea = viewRect[0] * viewRect[1]
        const perfOn = hasTimeSpanRecorder()
        const tPre0 = perfOn ? timestampMS() : 0
        //预计算聚类索引与尺寸缓存：renderPtName 原本每个站点要 4 次
        //在 clusters 中线性查找所属 cluster 并重复计算最大值，大地图下极慢。
        //这里一次性完成，后续查找均为 O(1)。
        const clusters = staClusterStore.getStaClusters() || []
        const clusterForPt = new Map<number, ControlPoint[] | undefined>()
        clusters.forEach(cluster=>{
            cluster.forEach(pt=>{
                clusterForPt.set(pt.id, cluster)
            })
        })
        const clusterMaxSizes = new Map<ControlPoint[], { ptSize:number, ptNameSize:number, ptNameSSize:number, ptNameSnapSize:number }>()
        clusters.forEach(cluster=>{
            clusterMaxSizes.set(cluster, {
                ptSize: getClusterMaxSizePure(cluster, id => saveStore.getLinesDecidedPtSize(id)),
                ptNameSize: getClusterMaxSizePure(cluster, id => saveStore.getLinesDecidedPtNameSize(id)),
                ptNameSSize: getClusterMaxSizePure(cluster, id => saveStore.getLinesDecidedPtNameSSize(id)),
                ptNameSnapSize: getClusterMaxSizePure(cluster, id => saveStore.getLinesDecidedPtNameSnapSize(id))
            })
        })
        const precomputed: StaNamePrecomputed = { clusterForPt, clusterMaxSizes }
        if(perfOn){
            recordTimeSpan('站名-预计算', timestampMS() - tPre0)
        }
        const tLoop0 = perfOn ? timestampMS() : 0
        pts.forEach(pt=>{
            const needReportRect = !needReportRectPts || needReportRectPts.includes(pt.id)
            renderPtName(ctx, pt, needReportRect, undefined, noOmit, precomputed)
        })
        if(perfOn){
            recordTimeSpan('站名-逐点', timestampMS() - tLoop0)
            recordTimeSpan('站名-meta查询', metaQueryAcc)
            metaQueryAcc = 0
        }
    }
    function renderPtNameById(ctx:CvsContext, ptId:number, needReportRect?:boolean, markRoot?:'free'|'snapVague'|'snapAccu'){
        const pt = saveStore.getPtById(ptId);
        if(pt)
            return renderPtName(ctx, pt, needReportRect, markRoot)
    }
    /**
     * 判定逻辑已提取为 getStaPtStyleMeta（cascadeRuntime.ts）的统一 meta 查询
     * （2026-11-10 批次 B 起改问该点级联），与 ControlPointOptions 顶部提示
     * 共用同一路径；一次查询取用 noStaName（站名）与 noLeader（引导线，
     * 2026-10-31）两个抑制标志
     */
    //被 noStaName 抑制的站名在编辑器内的渲染不透明度
    const suppressedNameAlpha = 0.4
    function renderPtName(ctx:CvsContext, pt:ControlPoint, needReportRect?:boolean, markRoot?:'free'|'snapVague'|'snapAccu', noOmit = false, precomputed?: StaNamePrecomputed){
        //视口省略先行（大地图性能：全图 16k 点时级联 meta 查询实测 ~40ms/帧）：
        //被省略的站点不可见，无需 meta 查询与其后的绘制/登记——省略条件与
        //renderPtNameBody 内完全一致（globalPos/checkOmittable），行为等价
        if(!noOmit && pt.nameP){
            const globalPosEarly = coordAdd(pt.pos, pt.nameP)
            if(checkOmittable(globalPosEarly))
                return
        }
        const perfOn = hasTimeSpanRecorder()
        const tMeta0 = perfOn ? timestampMS() : 0
        const styleMeta = getStaPtStyleMeta(pt)
        if(perfOn){
            metaQueryAcc += timestampMS() - tMeta0
        }
        const suppressed = !!styleMeta.noStaName
        if(suppressed && renderOptionsStore.exporting){
            //导出时与"无站名"同一语义：清除已登记的包围盒，避免不可见站名仍参与命中检测
            if(needReportRect)
                staNameRectStore.setStaNameRect(pt.id, undefined)
            return
        }
        //编辑器内被抑制的站名以低不透明度照常渲染（含引线/FOB 糊弄块），
        //包围盒照常登记，便于用户定位与拖动编辑
        let oriAlpha:number|undefined
        if(suppressed){
            oriAlpha = ctx.globalAlpha || 1
            ctx.globalAlpha = oriAlpha * suppressedNameAlpha
        }
        try{
            renderPtNameBody(ctx, pt, needReportRect, markRoot, noOmit, precomputed, suppressed, !!styleMeta.noLeader)
        }finally{
            if(oriAlpha !== undefined)
                ctx.globalAlpha = oriAlpha
        }
    }
    function renderPtNameBody(ctx:CvsContext, pt:ControlPoint, needReportRect?:boolean, markRoot?:'free'|'snapVague'|'snapAccu', noOmit = false, precomputed?: StaNamePrecomputed, suppressed = false, leaderSuppressed = false){
        if(!pt.nameP)
            return;
        const globalPos = coordAdd(pt.pos, pt.nameP)
        if((!noOmit && checkOmittable(globalPos)))
            return
        //读取站点所属 cluster 的预计算最大尺寸；
        //无预计算结果时（如 renderPtNameById 单独调用）回退到原接口。
        function getClusterMaxSize(sizeType:'ptSize'|'ptNameSize'|'ptNameSSize'|'ptNameSnapSize'):number{
            if(precomputed){
                const cluster = precomputed.clusterForPt.get(pt.id)
                if(cluster){
                    const sizes = precomputed.clusterMaxSizes.get(cluster)
                    if(sizes) return sizes[sizeType]
                }
                //未聚类的单点：直接取该点自身尺寸
                if(sizeType === 'ptSize') return saveStore.getLinesDecidedPtSize(pt.id)
                if(sizeType === 'ptNameSize') return saveStore.getLinesDecidedPtNameSize(pt.id)
                if(sizeType === 'ptNameSSize') return saveStore.getLinesDecidedPtNameSSize(pt.id)
                return saveStore.getLinesDecidedPtNameSnapSize(pt.id)
            }
            return staClusterStore.getMaxSizePtWithinCluster(pt.id, sizeType)
        }
        //字体大小：优先使用pt内设置的值，若pt内的值为undefined或0，再去找cluster内最大的
        const fontSizeRatio = Number(pt.nameSize) || getClusterMaxSize('ptNameSize')
        //副站名字体大小：与主站名同样的三个来源（点级 nameSSize → cluster 内最大 → 线路推导），
        //全部为0/undefined时维持原行为，跟随主站名的 fontSizeRatio
        const fontSizeRatioSub = Number(pt.nameSSize) || getClusterMaxSize('ptNameSSize') || fontSizeRatio
        const rowHeight = cs.config.staNameRowHeight * fontSizeRatio
        if(!noOmit){
            //决定要不要糊弄
            const rowToAreaRatio = rowHeight / viewRectArea
            const thrs = staNameFobThrsBase * (Number(editorLocalConfigStore.staNameFob) || 1)
            const fob = rowToAreaRatio < thrs
            if(fob){
                const rect = staNameMainRectStore.getStaNameMainRect(pt.id)
                if(rect){
                    let oriAlpha = ctx.globalAlpha || 1
                    ctx.globalAlpha = 0.4
                    fillQuad(ctx, rect, '#666')
                    ctx.globalAlpha = oriAlpha
                    return
                }
            }
        }
        const alignX = pt.anchorX ?? sgn(pt.nameP[0])
        const alignY = pt.anchorY ?? sgn(pt.nameP[1])
        const align:SgnCoord = [alignX, alignY]
        const ptSizeRatio = getClusterMaxSize('ptSize')
        const ptRadius = ptSizeRatio * cs.config.ptStaSize

        let drawLeader:boolean
        if(leaderSuppressed){
            //样式声明不画引导线（meta.noLeader）：编辑器与导出均不画，
            //优先级高于用户设置（样式只能 suppress、不能强制画）
            drawLeader = false
        }
        else if(typeof pt.noLeader == 'boolean'){
            drawLeader = !pt.noLeader
        } else {
            const dist = Math.sqrt(pt.nameP[0] ** 2 + pt.nameP[1] ** 2)
            const snapDistRatio = getClusterMaxSize('ptNameSnapSize')
            const snapDist = cs.config.snapOctaClingPtNameDist * snapDistRatio
            drawLeader = dist > (snapDist * sqrt2 + 0.01)
        }
         
        if(drawLeader){
            ctx.beginPath()
            ctx.lineWidth = 2*fontSizeRatio
            ctx.strokeStyle = "#999"
            const nodeDistToCenter = ptRadius * 1.6
            const linkStart = coordTwinShrink(globalPos, pt.pos, nodeDistToCenter)
            ctx.moveTo(linkStart[0], linkStart[1])
            ctx.lineTo(...globalPos)
            ctx.stroke()
        }

        const ptCarpet = pt.nameCarpet
        const globalCarpet = cs.config.staNameCarpet
        //宽度倍率为0（或负数）时不绘制基底，直接传false以省去整组strokeText draw call
        const carpetWidthRatio = ptCarpet?.width ?? globalCarpet.width ?? 1
        const carpetStroke = carpetWidthRatio <= 0 ? false : {
            width: cs.config.staNameFontSize * fontSizeRatio/4 * carpetWidthRatio,
            color: ptCarpet?.color ?? globalCarpet.color ?? cs.config.bgColor,
            //drawText 的 carpet 描边会覆盖 globalAlpha（设为 opacity），被抑制的站名需把淡化折进 opacity
            opacity: (ptCarpet?.opacity ?? globalCarpet.opacity ?? 0.8) * (suppressed ? suppressedNameAlpha : 1)
        }
        //缩放倍率回退链：主值“本点值 → 1”；副值“本点副值 → 本点主值 → 1”
        const nameSx = resolveTextScale(pt.nameScaleX)
        const nameSy = resolveTextScale(pt.nameScaleY)
        const nameSSx = resolveTextScale(pt.nameSScaleX, nameSx)
        const nameSSy = resolveTextScale(pt.nameSScaleY, nameSy)
        const rects = drawText(ctx, globalPos, align, undefined, {
            text: pt.name,
            color: cs.config.staNameColor,
            font: cs.config.staNameFont,
            weight: cs.config.staNameFontWeight,
            style: cs.config.staNameFontStyle,
            fontSize: cs.config.staNameFontSize * fontSizeRatio,
            rowHeight: cs.config.staNameRowHeight * fontSizeRatio
        },{
            text: pt.nameS,
            color: cs.config.staNameSubColor,
            font: cs.config.staNameSubFont,
            weight: cs.config.staNameSubFontWeight,
            style: cs.config.staNameSubFontStyle,
            fontSize: cs.config.staNameSubFontSize * fontSizeRatioSub,
            rowHeight: cs.config.staNameSubRowHeight * fontSizeRatioSub
        },
        carpetStroke, needReportRect ? 'both' : 'draw', undefined, pt.nameAngle,
        nameSx, nameSy, nameSSx, nameSSy)

        if(rects){
            staNameRectStore.setStaNameRect(pt.id, rects.rectFull)
            staNameMainRectStore.setStaNameMainRect(pt.id, rects.rectMain)
            if(markRoot){
                drawQuad(ctx, rects.rectFull)
            }
        }else if(needReportRect){
            //主、副站名均为空时不产生包围盒，需清除缓存的矩形，
            //否则旧矩形（或历史写入的退化四边形）仍参与命中检测
            staNameRectStore.setStaNameRect(pt.id, undefined)
        }

        if(markRoot){
            ctx.beginPath()
            ctx.fillStyle = 'white'
            const rootBgRadius = 6 * fontSizeRatio
            ctx.arc(...globalPos, rootBgRadius, 0, 2*Math.PI)
            ctx.fill()
            ctx.beginPath()
            if(markRoot == 'snapAccu')
                ctx.fillStyle = 'green'
            else if(markRoot == 'snapVague')
                ctx.fillStyle = 'orange'
            else
                ctx.fillStyle = 'red'
            const rootRadius = 4 * fontSizeRatio
            ctx.arc(...globalPos, rootRadius, 0, 2*Math.PI)
            ctx.fill()
        }
    }
    function checkOmittable(globalPos:Coord){
        const { cvsWidth, cvsHeight } = saveStore
        const rect = [[...globalPos],[...globalPos]]
        rect[0][0] -= 200
        rect[1][0] += 200
        rect[0][1] -= 75
        rect[1][1] += 75
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        if(rect[1][0]/cvsWidth < left)
            return true
        if(rect[0][0]/cvsWidth > right)
            return true
        if(rect[1][1]/cvsHeight < top)
            return true
        if(rect[0][1]/cvsHeight > bottom)
            return true
        return false
    }
    return { renderAllPtName, renderPtName, renderPtNameById }
})