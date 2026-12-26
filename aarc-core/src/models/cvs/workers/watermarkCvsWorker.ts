// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useExportLocalConfigStore } from "aarc-core/app/localConfig/exportLocalConfig"
import { defineStore } from "pinia"
import { CvsContext } from "../common/cvsContext"
import { useSaveStore } from "aarc-core/models/stores/saveStore"

export const useWatermarkCvsWorker = defineStore('watermarkCvsWorker',()=>{
    const exportLocalConfig = useExportLocalConfigStore()
    const saveStore = useSaveStore()
    function renderWatermark(ctx:CvsContext, nowTime:'beforeMain'|'afterMain', forExport?:boolean){
        const cfg = exportLocalConfig.watermark ?? exportLocalConfig.waterMarkDefault()
        if(forExport){
            if(!cfg.enabled)
                return
        }else{
            if(!cfg.enabledPreview)
                return
        }
        const isUnder = !cfg.coverMode || cfg.coverMode === 'under'
        if(isUnder && nowTime === 'afterMain')
            return
        if(!isUnder && nowTime === 'beforeMain')
            return

        let fontSize = cfg.fontSize??30
        if(typeof fontSize === 'string'){ fontSize = parseInt(fontSize) }
        let opacity = cfg.opacity
        if(typeof opacity ==='string'){ opacity = parseFloat(opacity) }
        ctx.globalAlpha = opacity??0.3
        let xDist = cfg.xDist??0
        if(typeof xDist ==='string'){ xDist = parseInt(xDist) }
        let yDist = cfg.yDist??0
        if(typeof yDist ==='string'){ yDist = parseInt(yDist) }
        let xOffset = cfg.xOffset??0
        if(typeof xOffset ==='string'){ xOffset = parseInt(xOffset) }

        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillStyle = 'black'
        ctx.font = {fontSize, font:'sans-serif'}

        const text = cfg.text??'测试水印'
        const measureRes = ctx.measureText(text)
        const textWidth = measureRes.width
        const xDistUsed = (xDist ?? textWidth)+textWidth
        const yDistUsed = (yDist ?? fontSize)+fontSize
        let y = yDist/2
        let yIdx = 0
        let safety = 10000
        while(y < saveStore.cvsHeight && safety > 0){
            //确认初始x，使得最左侧的文字刚好在画布内
            let x = xDist/2 + yIdx*xOffset
            while(x > 0){
                x -= xDistUsed
            }
            while(x < saveStore.cvsWidth && safety > 0){
                //TODO:旋转
                ctx.fillText(text, x, y)
                x += xDistUsed
                safety--
            }
            y += yDistUsed
            yIdx++
        }
        ctx.globalAlpha = 1
    }
    return { renderWatermark }
})