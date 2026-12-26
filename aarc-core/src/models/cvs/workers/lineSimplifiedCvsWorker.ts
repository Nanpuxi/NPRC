// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, FormalPt } from "aarc-core/models/coord";
import { SpanRenderInfo, useFormalizedLineStore } from "aarc-core/models/stores/saveDerived/formalizedLineStore";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { Line, LineType } from "aarc-core/models/save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { keepOrderSort } from "aarc-core/utils/lang/keepOrderSort";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";
import { formalize } from "aarc-core/utils/lineUtils/formalize";

export const useLineSimplifiedCvsWorker = defineStore('lineSimplifiedCvsWorker', ()=>{
    const saveStore = useSaveStore()
    const lineStateStore = useLineStateStore()
    const cs = useConfigStore()
    const formalizedLineStore = useFormalizedLineStore()
    function renderAllLines(ctx:CvsContext, options:{lineWidth:number, lines?:Line[], filterNotOpened?:boolean}){
        const renderSpan = (info: SpanRenderInfo, lineWidth: number)=>{
            const poss = info.formalPts.map(x=>x.pos)
            let lineWidthHere = lineWidth
            if(info.line.type === LineType.terrain){
                const originalWidth = cs.config.lineWidth * (info.line.width||1)
                lineWidthHere = Math.max(lineWidth, originalWidth)
            }
            renderLine(ctx, info.line, poss, lineWidthHere, info.color)
        }
        const formalizedLines:{lineId:number, pts:FormalPt[]}[] = []
        formalizedLineStore.enumerateFormalizedLines((lineId, pts)=>{
            formalizedLines.push({lineId, pts})
        })
        const targets:{lineInfo:Line, pts:FormalPt[]}[] = []
        // 默认按照saveStore.linesSortedByZIndex的顺序渲染（这个顺序一直都是对的）
        let lines = saveStore.linesSortedByZIndex
        if(options.lines){
            // 对于线路数组，如果传入了覆盖值，使用覆盖值
            lines = options.lines
        }
        lines.forEach(line=>{
            let pts = formalizedLines.find(x=>x.lineId === line.id)?.pts
            if(!pts || pts.length===0){
                // 主画布渲染会省略视野外线路并清除其formalPts缓存，此处按需现算并回填
                // （缩略图与视角无关，必须拿到所有线路的数据）
                const rawPts = saveStore.getPtsByIds(line.pts)
                pts = rawPts.length>1 ? formalize(rawPts) : undefined
                if(pts)
                    formalizedLineStore.setLinesFormalPts(line.id, pts)
            }
            //isFake的线不绘入略缩图
            if(pts && !line.isFake)
                targets.push({lineInfo:line, pts}) 
        })
        keepOrderSort(targets, (a,b)=>b.lineInfo.type-a.lineInfo.type)
        for(const target of targets){
            const spanInfos = formalizedLineStore.collectSpanRenderInfos(target.lineInfo, options.filterNotOpened)
            for(const info of spanInfos){
                renderSpan(info, options.lineWidth)
            }
        }
    }
    function renderLine(ctx:CvsContext, lineInfo:Line, pts:Coord[], lineWidth:number, overrideColor?: string){
        if(pts.length<=1)
            return
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = lineWidth
        const color = overrideColor ?? lineStateStore.getLineActualColor(lineInfo)
        ctx.strokeStyle = color
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(...pts[0])
        for(let i=1;i<pts.length;i++){
            ctx.lineTo(...pts[i])
        }
        if(lineInfo.isFilled){
            ctx.fill()
        }else{
            ctx.stroke()
        }
    }
    return {
        renderAllLines
    }
})