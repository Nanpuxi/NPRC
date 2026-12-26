// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useEnvStore } from "aarc-core/models/stores/envStore";
import { useCvs, useCvsBlocksControlStore } from "../common/cvs";
import { useLineCvsWorker } from "../workers/lineCvsWorker";
import { usePointCvsWorker } from "../workers/pointCvsWorker";
import { useStaNameCvsWorker } from "../workers/staNameCvsWorker";
import { useClusterCvsWorker } from "../workers/clusterCvsWorker";
import { defineStore } from "pinia";
import { useTerrainSmoothCvsWorker } from "../workers/terrainSmoothCvsWorker";
import { LineType } from "aarc-core/models/save";
import { useTextTagCvsWorker } from "../workers/textTagCvsWorker";
import { ref, shallowRef } from "vue";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { timestampMS } from "aarc-core/utils/timeUtils/timestamp";
import { useTimeSpanClock, hasTimeSpanRecorder, recordTimeSpan } from "aarc-core/utils/timeUtils/timeSpanClock";
import { CvsContext, CvsBlock } from "../common/cvsContext";
import { useAdsCvsWorker } from "../workers/adsCvsWorker";
import { AdsRenderType, ExportGridLayer, ExportGridLevel } from "aarc-core/app/localConfig/exportLocalConfig";
import { usePointLinkStore } from "aarc-core/models/stores/pointLinkStore";
import { usePointLinkCvsWorker } from "../workers/pointLinkCvsWorker";
import { useWatermarkCvsWorker } from "../workers/watermarkCvsWorker";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { getActiveStaStyle } from "../staStyle/chain";
import { getAllLeveledSandboxedStaStyles, prepareStaCascadeFrame } from "../staStyle/cascadeRuntime";
import { getSandboxedTagStylesInChain } from "../tagStyle/chain";
import { useBgRefImageCvsWorker } from "../workers/bgRefImageCvsWorker";
import { useGridCvsWorker } from "../workers/gridCvsWorker";
import { Context as SvgCanvasContext } from '@aurouscia/svgcanvas';
import { optimizeSvg } from "aarc-core/utils/svgUtils/optimizeSvg";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { useUndoStore } from "aarc-core/models/stores/utils/undoStore";
import { bumpToolDataEpoch } from "aarc-core/models/customTool/epoch";
import { listDrawableSandboxedTools, renderCustomToolsAt } from "aarc-core/models/customTool/render";
import { useCollabSessionStore } from "aarc-core/models/collab/collabSessionStore";
import { useRemoteRenderScheduler } from "aarc-core/models/collab/remoteRenderScheduler";
import { getCoreConfig } from "aarc-core/app/coreConfig";


export interface MainCvsRenderingOptions{
    /** 这次渲染前哪些站名位置移动了？不提供即为所有 */
    movedStaNames?: number[],
    /** 阻止“渲染后”钩子触发 */
    suppressRenderedCallback?: boolean
    /** 指定画布上下文 */
    ctx?: CvsContext
    /** 广告水印 (no/less/more) */
    withAds?: AdsRenderType
    /** 背景参考图 */
    withBgRefImage?: boolean
    /** 导出网格线 (none/under/over) */
    withGridLayer?: ExportGridLayer
    /** 导出网格等级 (1-5) */
    withGridLevel?: ExportGridLevel
}

export const useMainCvsDispatcher = defineStore('mainCvsDispatcher', ()=>{
    const envStore = useEnvStore()
    const cs = useConfigStore()
    const renderOptionsStore = useRenderOptionsStore()
    const canvasIdPrefix = 'main'
    const { getCtx: getCtx } = useCvs(canvasIdPrefix)
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const pointLinkStore = usePointLinkStore()

    const { renderAllLines } = useLineCvsWorker()
    const { renderAllPoints } = usePointCvsWorker()
    const { renderClusters, getClustersRenderingData } = useClusterCvsWorker()
    const { renderAllPtName } = useStaNameCvsWorker()
    const { renderAllTerrainSmooth } = useTerrainSmoothCvsWorker()
    const { renderAllTextTags } = useTextTagCvsWorker()
    const { renderAllLinks } = usePointLinkCvsWorker()
    const { renderAds } = useAdsCvsWorker()
    const { renderWatermark } = useWatermarkCvsWorker()
    const { renderBgRefImage } = useBgRefImageCvsWorker()
    const { renderGrid } = useGridCvsWorker()
    const saveStore = useSaveStore()
    const afterMainCvsRendered = shallowRef<()=>void>()
    let afterMainCvsRenderedWarned = false
    /** 由宿主注入“主画布渲染完成”回调（web 在 Editor.vue 注册、离开时传 undefined 注销） */
    function initAfterMainCvsRendered(cb?: ()=>void){
        afterMainCvsRendered.value = cb
        afterMainCvsRenderedWarned = false
    }
    function notifyMainCvsRendered(){
        // 先把当前状态压入 undo 栈，再调宿主回调（decoupling-step17 工作包 C2；
        // 原在宿主回调内最后执行，回调内各项互相独立，顺序无关）
        const save = saveStore.save
        if(save){
            useUndoStore().push(save)
            // 协作会话的本地 op 捕获（未在会话中时为一次状态检查后直返）
            useCollabSessionStore().captureLocalOp()
        }
        if(afterMainCvsRendered.value){
            afterMainCvsRendered.value()
        }else if(!afterMainCvsRenderedWarned){
            console.warn('afterMainCvsRendered 未注入，宿主需调用 initAfterMainCvsRendered 注册')
            afterMainCvsRenderedWarned = true
        }
    }
    const isRendering = ref(false)
    //recorder（perfLab headless 性能分析）注册时同样启用计时，无需开 console 日志
    const logRendering = getCoreConfig().logMainCvsRendering === true || hasTimeSpanRecorder()
    const { tic, toc } = useTimeSpanClock(logRendering)
    const visitorMode = ref(false)
    function renderMainCvs(options:MainCvsRenderingOptions){
        const tStart = logRendering ? timestampMS():0
        isRendering.value = true
        const { movedStaNames, suppressRenderedCallback } = options
        //数据代际：save 变更以"非 suppress 渲染"（编辑提交/undo/远程 op 等
        //数据提交收口）为代际边界，仅此时递增；录制到达/视图移动/参数改动等
        //suppress 渲染不代表数据变化——若无条件递增，工具录制缓存每帧失效，
        //形成"录制到达→重绘→失效→重录"每帧一次沙箱往返的活锁
        if(!suppressRenderedCallback)
            bumpToolDataEpoch()
        prepareStaCascadeFrame()
        const ctx = options.ctx || getCtx();
        const forExport = renderOptionsStore.exporting
        if(forExport){
            ctx.globalAlpha = renderOptionsStore.bgOpacity ?? 1
            ctx.fillStyle = cs.config.bgColor
            ctx.fillTotal()
            ctx.globalAlpha = 1
            if(options.withBgRefImage){
                renderBgRefImage(ctx)
            }
            if(options.withGridLayer === 'under'){
                renderGridForExport(ctx, options.withGridLevel)
            }
        }
        //自定义工具锚点：afterBg（导出背景填充后，最底）
        renderCustomToolsAt('afterBg', ctx)
        if(!visitorMode.value)
            renderWatermark(ctx, 'beforeMain', forExport)

        const creatingLinkOrSlice = pointLinkStore.isCreating
        tic()
        renderAllLines(ctx, LineType.terrain, 'carpet')
        tic('地形-地毯')
        renderAllTerrainSmooth(ctx, 'carpet')
        tic('地形-平滑地毯')
        renderAllTerrainSmooth(ctx, 'body')
        tic('地形-平滑')
        renderAllLines(ctx, LineType.terrain, 'body')
        tic('地形-本体')
        //自定义工具锚点：afterTerrain（地形块后、sunken 标签前）
        renderCustomToolsAt('afterTerrain', ctx)
        renderAllTextTags(ctx, 'sunken')
        //自定义工具锚点：afterSunkenTags（sunken 标签后、团/线路前）
        renderCustomToolsAt('afterSunkenTags', ctx)
        const clusterData = getClustersRenderingData()
        //团+连线槽位交错整体（协议顺序不变，见 diy-sta-style/README §2.1）
        const renderClustersAndLinks = () => {
            renderClusters(ctx, clusterData, 'carpet', creatingLinkOrSlice)
            renderAllLinks(ctx, 'carpet')
            renderClusters(ctx, clusterData, 'body', creatingLinkOrSlice)
            renderAllLinks(ctx, 'body')
            renderClusters(ctx, clusterData, 'core', creatingLinkOrSlice, !forExport)
            renderAllLinks(ctx, 'core')
            //top 顶层标记槽（2026-10-31 四层协议）：在链接 core 之后回放，
            //供方向箭头等须压过连线的标记使用
            renderClusters(ctx, clusterData, 'top')
        }
        //样式声明 clusterZOrder:'under'（2026-10-27）：团+连线垫在"线路+车站"之下
        if(getActiveStaStyle().clusterZOrder === 'under'){
            renderClustersAndLinks()
            tic('集群')
            //自定义工具锚点：afterClusters（团+链接块后）
            renderCustomToolsAt('afterClusters', ctx)
            renderAllLines(ctx, LineType.common)
            tic('线路')
            //自定义工具锚点：afterLines（线路后、点前）
            renderCustomToolsAt('afterLines', ctx)
            renderAllPoints(ctx, forExport, forExport)
            tic('点')
            //自定义工具锚点：afterPoints（点后）
            renderCustomToolsAt('afterPoints', ctx)
        }else{
            renderAllLines(ctx, LineType.common)
            tic('线路')
            //自定义工具锚点：afterLines（线路后、点前）
            renderCustomToolsAt('afterLines', ctx)
            renderAllPoints(ctx, forExport, forExport)
            tic('点')
            //自定义工具锚点：afterPoints（点后、团+链接块前）
            const perfPt0 = hasTimeSpanRecorder() ? timestampMS() : 0
            renderCustomToolsAt('afterPoints', ctx)
            if(perfPt0){
                recordTimeSpan('锚点-afterPoints', timestampMS() - perfPt0)
            }
            const perfCl0 = hasTimeSpanRecorder() ? timestampMS() : 0
            renderClustersAndLinks()
            if(perfCl0){
                recordTimeSpan('集群-整体', timestampMS() - perfCl0)
            }
            tic('集群')
            //自定义工具锚点：afterClusters（团+链接块后）
            renderCustomToolsAt('afterClusters', ctx)
        }
        renderAllPtName(ctx, movedStaNames, forExport)
        tic('站名')
        //自定义工具锚点：afterStaNames（站名后、非下沉标签前）
        renderCustomToolsAt('afterStaNames', ctx)
        renderAllTextTags(ctx, 'notSunken')
        toc('标签')
        //自定义工具锚点：afterTextTags（标签后、广告/水印前）
        renderCustomToolsAt('afterTextTags', ctx)

        if(options.withAds){
            renderAds(ctx, options.withAds)
        }
        if(forExport && options.withGridLayer === 'over'){
            renderGridForExport(ctx, options.withGridLevel)
        }
        if(!visitorMode.value)
            renderWatermark(ctx, 'afterMain', forExport)
        //自定义工具锚点：overAll（最顶）
        renderCustomToolsAt('overAll', ctx)
        isRendering.value = false
        if(logRendering){
            const tEnd = logRendering ? timestampMS():0
            console.log(`[${tEnd - tStart}ms] <主画布渲染>----------`)
        }
        if(!options.ctx){
            // 主画布整帧渲染完成（导出等指定独立 ctx 的分支不算）
            useRemoteRenderScheduler().notifyMainCvsRenderedNow()
        }
        if(!suppressRenderedCallback)
            notifyMainCvsRendered()
    }
    /**
     * 导出前的自定义工具预热：exporting 进工具录制缓存键，导出帧相对编辑器缓存
     * 全部 miss，同步导出渲染只能得到"不画"。此处先做一次弃用画布渲染积累绘制
     * 请求，再等全部可绘制工具排空，随后的正式导出渲染即可命中录制缓存。
     * 调用方须已置 renderOptionsStore.exporting = true；无可绘制工具/无
     * OffscreenCanvas 时零开销直返。
     */
    async function prepareCustomToolsForExport(){
        const tools = listDrawableSandboxedTools()
        if(tools.length === 0 || typeof OffscreenCanvas === 'undefined')
            return
        const cvs = new OffscreenCanvas(saveStore.cvsWidth, saveStore.cvsHeight)
        const ctx2d = cvs.getContext('2d')
        if(!ctx2d)
            return
        renderMainCvs({
            movedStaNames: [],
            suppressRenderedCallback: true,
            ctx: new CvsContext(new CvsBlock(1, 0, 0, ctx2d))
        })
        await Promise.all(tools.map(t => t.whenDrawSettled()))
    }
    /**
     * 导出前的沙箱文字标签样式预热：exporting 属于标签样式录制签名（tagStyle/
     * collect.ts 的 tagStamp），导出帧相对编辑器缓存全部 miss，同步导出渲染只能
     * 得到 defer 兜底（内置样式）。此处先以当前帧上下文做一次弃用画布渲染积累
     * 录制请求，再等生效链上全部沙箱样式录制排空，随后的正式导出渲染即可命中
     * 自定义录制缓存。调用方须已置 renderOptionsStore.exporting = true；链上无
     * 沙箱样式时零开销直返（对标 prepareStaStylesForExport）
     */
    async function prepareTagStylesForExport(){
        const styles = getSandboxedTagStylesInChain()
        if(styles.length === 0 || typeof OffscreenCanvas === 'undefined')
            return
        const cvs = new OffscreenCanvas(saveStore.cvsWidth, saveStore.cvsHeight)
        const ctx2d = cvs.getContext('2d')
        if(!ctx2d)
            return
        renderMainCvs({
            movedStaNames: [],
            suppressRenderedCallback: true,
            ctx: new CvsContext(new CvsBlock(1, 0, 0, ctx2d))
        })
        await Promise.all(styles.map(s => s.whenRecordingsSettled()))
    }
    /**
     * 导出前的沙箱车站样式预热：exporting 属于车站样式录制签名（staStyle/types.ts 的
     * StaRenderFrameContext），导出帧相对编辑器缓存全部 miss，同步导出渲染只能得到
     * defer 兜底（内置样式）。此处先以当前帧上下文做一次弃用画布渲染积累录制请求，
     * 再等链上全部沙箱样式录制排空，随后的正式导出渲染即可命中自定义录制缓存。
     * 调用方须已置 renderOptionsStore.exporting = true；链上无沙箱样式时零开销直返。
     */
    async function prepareStaStylesForExport(){
        //级联后取全集：全局链 ∪ 存档内全部点/线/组链的沙箱样式并集（§5）
        const styles = getAllLeveledSandboxedStaStyles()
        if(styles.length === 0 || typeof OffscreenCanvas === 'undefined')
            return
        const cvs = new OffscreenCanvas(saveStore.cvsWidth, saveStore.cvsHeight)
        const ctx2d = cvs.getContext('2d')
        if(!ctx2d)
            return
        renderMainCvs({
            movedStaNames: [],
            suppressRenderedCallback: true,
            ctx: new CvsContext(new CvsBlock(1, 0, 0, ctx2d))
        })
        await Promise.all(styles.map(s => s.whenRecordingsSettled()))
    }
    async function renderMainCvsToSvgBlob(options?: Pick<MainCvsRenderingOptions, 'withAds' | 'withBgRefImage' | 'withGridLayer' | 'withGridLevel'>):Promise<Blob>{
        const cvsWidth = saveStore.cvsWidth
        const cvsHeight = saveStore.cvsHeight
        const svgCtx = new SvgCanvasContext({ width: cvsWidth, height: cvsHeight })
        const ctx = new CvsContext(new CvsBlock(1, 0, 0, svgCtx))
        const originalExporting = renderOptionsStore.exporting
        renderOptionsStore.exporting = true
        try{
            await prepareStaStylesForExport()
            await prepareTagStylesForExport()
            await prepareCustomToolsForExport()
            renderMainCvs({
                movedStaNames: [],
                suppressRenderedCallback: true,
                ctx,
                withAds: options?.withAds ?? 'no',
                withBgRefImage: options?.withBgRefImage ?? false,
                withGridLayer: options?.withGridLayer ?? 'none',
                withGridLevel: options?.withGridLevel
            })
            const svgStr = svgCtx.getSerializedSvg(true)
            let optimizedSvgStr = svgStr
            try{
                optimizedSvgStr = await optimizeSvg(svgStr)
            }catch(e){
                console.error('SVGO 优化失败，使用原始 SVG', e)
            }
            return new Blob([optimizedSvgStr], { type: 'image/svg+xml;charset=utf-8' })
        }finally{
            renderOptionsStore.exporting = originalExporting
        }
    }
    let renderSeq = 0
    envStore.rerender = (_changedLines, movedStaNames)=>{
        // TODO：将rerender的参数改为对象
        if(logRendering){
            renderSeq++
            console.log(`[渲染] #${renderSeq} rerender（非 suppress，含 undo/op 语义）`)
        }
        renderMainCvs({
            movedStaNames
        })
    }
    envStore.rerenderNonEditing = ()=>{
        if(logRendering){
            renderSeq++
            console.log(`[渲染] #${renderSeq} rerenderNonEditing（suppress）`)
        }
        renderMainCvs({
            movedStaNames: undefined,
            suppressRenderedCallback: true
        })
    }
    cvsBlocksControlStore.blocksReformHandler.push(()=>{
        renderMainCvs({
            movedStaNames:undefined,
            suppressRenderedCallback:true
        })
    })
    // 协作远程 op 的调度渲染入口（渲染函数注入给 remoteRenderScheduler）
    useRemoteRenderScheduler().initRemoteRenderScheduler(()=>renderMainCvs({}))
    function renderGridForExport(ctx: CvsContext, level?: ExportGridLevel){
        if(!level)
            return
        renderGrid(ctx, {
            viewRectInRatio: { left:0, right:1, top:0, bottom:1 },
            level: level,
            updateSnapGridIntv: false
        })
    }
    return { renderMainCvs, renderMainCvsToSvgBlob, prepareStaStylesForExport, prepareTagStylesForExport, prepareCustomToolsForExport, initAfterMainCvsRendered, canvasIdPrefix, visitorMode }
})