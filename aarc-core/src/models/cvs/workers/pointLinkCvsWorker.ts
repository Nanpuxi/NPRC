// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { ControlPointLinkType, ControlPointSta } from "aarc-core/models/save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useEnvStore } from "aarc-core/models/stores/envStore";
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore";
import { useCvsBlocksControlStore } from "../common/cvs";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { defaultStaStyle } from "../staStyle/defaultStaStyle";
import { resolveStaChainParams } from "../staStyle/chain";
import { getStaStyleSpread, staCascadeEntriesMeta, wiredStaStyleChain } from "../staStyle/cascadeRuntime";
import { getStaPalette } from "../staStyle/collect";
import { noopStaCanvas, replayStaInstructions, StaCanvasRecorder, StaCanvasExecutor } from "../staStyle/adapters";
import { isStaDeferRecording, isStaNoneRecording, StaInstruction, StaLinkInfo, StaLinkLayeredCanvas, StaPaintResolver, StaRenderFrameContext, StationStyle } from "../staStyle/types";
import { hasTimeSpanRecorder, recordTimeSpan } from "aarc-core/utils/timeUtils/timeSpanClock";
import { timestampMS } from "aarc-core/utils/timeUtils/timestamp";

/** 单条链接的三槽录制缓存项 */
interface LinkRecEntry {
    stamp: string
    value: LinkRecording
}
/** 单条链接的三槽录制 */
interface LinkRecording {
    carpet: StaInstruction[]
    body: StaInstruction[]
    core: StaInstruction[]
}
/** 收集结果：链接渲染信息 + 稳定 key（与 save.pointLinks 遍历顺序一一对应） */
interface CollectedLink {
    key: string
    info: StaLinkInfo
    /** 在 save.pointLinks 中的下标（级联决议结果 linkEntries 按其对齐，§4.5） */
    idx: number
}

export const usePointLinkCvsWorker = defineStore('pointLinkCvsWorker',()=>{
    const saveStore = useSaveStore()
    const staClusterStore = useStaClusterStore()
    const cs = useConfigStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const renderOptionsStore = useRenderOptionsStore()
    const envStore = useEnvStore()

    /** 收集全部有效链接的渲染信息（失效/同点链接剔除；key 与 info 一一对应） */
    function collectLinks(): CollectedLink[]{
        const links = saveStore.save?.pointLinks
        const res: CollectedLink[] = []
        if(!links)
            return res
        const activeId = envStore.activePt?.id
        for(let idx = 0; idx < links.length; idx++){
            const link = links[idx]
            const pt0 = saveStore.getPtById(link.pts[0])
            const pt1 = saveStore.getPtById(link.pts[1])
            if(!pt0 || !pt1)
                continue //已失效的link
            if(pt0.id === pt1.id)
                continue //同一点
            const size0 = staClusterStore.getMaxSizePtWithinCluster(pt0.id, 'ptSize')
            const size1 = staClusterStore.getMaxSizePtWithinCluster(pt1.id, 'ptSize')
            res.push({
                //链接无 id：key = 排序端点 id + type（端点几何/尺寸进签名，见 linkStamp）
                key: linkKey(pt0.id, pt1.id, link.type),
                idx,
                info: {
                    endIds: [pt0.id, pt1.id],
                    pts: [[pt0.pos[0], pt0.pos[1]], [pt1.pos[0], pt1.pos[1]]],
                    type: link.type,
                    sizeRatio: Math.min(size0, size1),
                    staEnds: [pt0.sta === ControlPointSta.sta, pt1.sta === ControlPointSta.sta],
                    endSizes: [size0, size1],
                    active: pt0.id === activeId || pt1.id === activeId
                }
            })
        }
        return res
    }
    function linkKey(id0: number, id1: number, type: ControlPointLinkType): string {
        return id0 <= id1 ? `${id0}-${id1}|${type}` : `${id1}-${id0}|${type}`
    }
    /** 签名：信息快照 + frame（active 不进签名，同点级 active 语义） */
    function linkStamp(info: StaLinkInfo, frame: StaRenderFrameContext): string {
        return JSON.stringify([info.pts, info.type, info.sizeRatio, info.staEnds, info.endSizes, frame])
    }
    function recordLink(info: StaLinkInfo, frame: StaRenderFrameContext, style: StationStyle): LinkRecording {
        const carpet = new StaCanvasRecorder()
        const body = new StaCanvasRecorder()
        const core = new StaCanvasRecorder()
        //样式未提供 drawLink（旧脚本/内置 default 外的样式）：三槽全空 = 委托 default
        if(style.drawLink)
            style.drawLink(info, { carpet, body, core }, frame)
        return { carpet: carpet.instructions, body: body.instructions, core: core.instructions }
    }
    function playSlot(rec: LinkRecording, renderLayer: 'carpet'|'body'|'core', info: StaLinkInfo,
        frame: StaRenderFrameContext, ctx: CvsContext, resolve: StaPaintResolver){
        const slot = renderLayer === 'carpet' ? rec.carpet : renderLayer === 'body' ? rec.body : rec.core
        //委托 default（空槽/显式 defer）：以 default 补画本层，其余层传 noop 画布；
        //显式不画（none）：本层跳过
        if(isStaDeferRecording(slot)){
            const executor = new StaCanvasExecutor(ctx, resolve)
            const layers: StaLinkLayeredCanvas = {
                carpet: renderLayer === 'carpet' ? executor : noopStaCanvas,
                body: renderLayer === 'body' ? executor : noopStaCanvas,
                core: renderLayer === 'core' ? executor : noopStaCanvas
            }
            defaultStaStyle.drawLink?.(info, layers, frame)
            return
        }
        if(isStaNoneRecording(slot))
            return
        replayStaInstructions(slot, ctx, resolve)
    }

    const linkCache = new Map<string, LinkRecEntry>()
    //录制指纹：palette（尺寸/颜色以烘焙值进录制）+ exporting + 逐链接级联链 id
    //与 recVersion（2026-11-10 批次 B，leveled-chains §4.5/§5：双端点合并决议，
    //样式切换/沙箱样式录制异步到达/任一端侧链变化均须重录）+ 逐链接链各级样式的
    //全局决议参数（2026-11，diy-style-params：全局参数是链接录制的输入，变化须
    //整体重录；链接无单元级参数——端点的点级覆盖与线/组参数（批次 A2 拍板 4
    //不推翻）只影响点级/团级录制，不进链接 info）
    //+ 逐链接合并条目元数据（key/spread/scopeAllowsCluster，批次 B：任一级链的
    //scopes/spread 变化改变合并链组成或候选资格，须整体重录）；
    //端点几何/尺寸变化经 linkStamp 逐条失配重录
    let recFingerprint = ''
    function ensureLinkRecording(key: string, info: StaLinkInfo, frame: StaRenderFrameContext, style: StationStyle): LinkRecEntry {
        const hit = linkCache.get(key)
        const stamp = linkStamp(info, frame)
        if(hit && hit.stamp === stamp)
            return hit
        const value = recordLink(info, frame, style)
        const entry = { stamp, value }
        linkCache.set(key, entry)
        return entry
    }

    function renderAllLinks(ctx:CvsContext, renderLayer:'carpet'|'body'|'core'){
        const perfOn = hasTimeSpanRecorder()
        const tCollect0 = perfOn ? timestampMS() : 0
        const links = collectLinks()
        const exporting = renderOptionsStore.exporting
        const palette = getStaPalette()
        //逐链接级联决议（§4.5 双端点合并 + §4.4 强传染前置）：与 save.pointLinks
        //按下标对齐（collectLinks 保留原下标）
        const spread = getStaStyleSpread()
        const styles = links.map(l => wiredStaStyleChain(spread.linkEntries[l.idx]))
        if(perfOn){
            recordTimeSpan('连线-收集', timestampMS() - tCollect0)
        }
        const tFp0 = perfOn ? timestampMS() : 0
        const fp = JSON.stringify(palette) + '|' + exporting
            + '|' + styles.map(s => s.id + ':' + (s.recVersion ?? 0)).join(',')
            + '|' + JSON.stringify(styles.map(s => resolveStaChainParams(s)))
            + '|' + JSON.stringify(links.map(l => staCascadeEntriesMeta(spread.linkEntries[l.idx])))
        if(perfOn){
            recordTimeSpan('连线-指纹', timestampMS() - tFp0)
        }
        if(fp !== recFingerprint){
            recFingerprint = fp
            linkCache.clear()
        }
        const frame: StaRenderFrameContext = { exporting, transparentMode: false, palette }
        const resolve: StaPaintResolver = (paint) => {
            if(typeof paint === 'string')
                return paint
            if(paint.$colorRef === 'palette')
                return palette[paint.key]
            return palette.mark
        }
        const tLoop0 = perfOn ? timestampMS() : 0
        for(let i = 0; i < links.length; i++){
            const { key, info } = links[i]
            if(!exporting && checkOmittableLink(info))
                continue
            //接线是共享实例上的易失状态：逐链接录制前即时重接（同团级循环）
            const style = wiredStaStyleChain(spread.linkEntries[links[i].idx])
            const entry = ensureLinkRecording(key, info, frame, style)
            playSlot(entry.value, renderLayer, info, frame, ctx, resolve)
        }
        if(perfOn){
            recordTimeSpan('连线-逐条', timestampMS() - tLoop0)
        }
    }
    function checkOmittableLink(info: StaLinkInfo){
        const { cvsWidth, cvsHeight } = saveStore
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        // fat link carpet 最宽：(ptStaLineWidth*3.5 + ptStaLineWidth) * sizeRatio
        const maxLineWidth = (cs.config.ptStaLineWidth * 3.5 + cs.config.ptStaLineWidth) * info.sizeRatio
        const padding = maxLineWidth / 2
        const [p0, p1] = info.pts
        const minX = Math.min(p0[0], p1[0]) - padding
        const maxX = Math.max(p0[0], p1[0]) + padding
        const minY = Math.min(p0[1], p1[1]) - padding
        const maxY = Math.max(p0[1], p1[1]) + padding
        if(maxX/cvsWidth < left)
            return true
        if(minX/cvsWidth > right)
            return true
        if(maxY/cvsHeight < top)
            return true
        if(minY/cvsHeight > bottom)
            return true
        return false
    }
    return {
        renderAllLinks,
        //样式 lab 实战场景收集用（sceneCollect.ts）
        collectLinks
    }
})
