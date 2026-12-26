// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { useLineSimplifiedCvsWorker } from "../workers/lineSimplifiedCvsWorker";
import { CvsBlock, CvsContext } from "../common/cvsContext";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { Line } from "aarc-core/models/save";
import { Context as SvgCanvasContext } from '@aurouscia/svgcanvas';
import { optimizeSvg } from "aarc-core/utils/svgUtils/optimizeSvg";

export const useMiniatureCvsDispatcher = defineStore('miniatureCvsDispatcher', ()=>{
    const lineSimplifiedCvsWorker = useLineSimplifiedCvsWorker()
    const saveStore = useSaveStore()

    function calcMiniatureLayout(sideLength: number) {
        const w = saveStore.cvsWidth
        const h = saveStore.cvsHeight
        let ratio: number
        let top = 0
        let left = 0
        if(w >= h){
            ratio = sideLength / w
            const diff = (w-h)/2
            top = -diff * ratio
        }else{
            ratio = sideLength / h
            const diff = (h-w)/2
            left = -diff * ratio
        }
        return { ratio, top, left }
    }

    function renderMiniatureCvs(options:{sideLength:number, lineWidth:number, lines?:Line[], filterNotOpened?:boolean}){
        const { sideLength, lineWidth, lines, filterNotOpened} = options
        const cvs = new OffscreenCanvas(sideLength, sideLength)
        const ctx2d = cvs.getContext('2d')
        if(ctx2d === null)
            throw new Error('ctx2d is null')
        const { ratio, top, left } = calcMiniatureLayout(sideLength)
        const ctx = new CvsContext(
            new CvsBlock(ratio, left, top, ctx2d)
        )
        ctx.fillStyle = 'white'
        ctx.fillTotal()
        lineSimplifiedCvsWorker.renderAllLines(ctx, {lineWidth: lineWidth/ratio, lines, filterNotOpened})
        return cvs
    }

    async function renderMiniatureCvsToSvgBlob(options:{sideLength:number, lineWidth:number, lines?:Line[], filterNotOpened?:boolean}):Promise<Blob>{
        const { sideLength, lineWidth, lines, filterNotOpened} = options
        const svgCtx = new SvgCanvasContext({ width: sideLength, height: sideLength })
        const { ratio, top, left } = calcMiniatureLayout(sideLength)
        const ctx = new CvsContext(
            new CvsBlock(ratio, left, top, svgCtx)
        )
        ctx.fillStyle = 'white'
        ctx.fillTotal()
        lineSimplifiedCvsWorker.renderAllLines(ctx, {lineWidth: lineWidth/ratio, lines, filterNotOpened})
        const svgStr = svgCtx.getSerializedSvg(true)
        let optimizedSvgStr = svgStr
        try {
            optimizedSvgStr = await optimizeSvg(svgStr)
        } catch (e) {
            console.error('SVGO 优化失败，使用原始 SVG', e)
        }
        return new Blob([optimizedSvgStr], { type: 'image/svg+xml;charset=utf-8' })
    }

    return {
        renderMiniatureCvs,
        renderMiniatureCvsToSvgBlob
    }
})
