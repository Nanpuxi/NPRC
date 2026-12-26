// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import { Line } from "aarc-core/models/save";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { isRing } from "aarc-core/utils/lineUtils/isRing";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";

export const useEmphasizeCvsWorker = defineStore('emphasizeCvsWorker', ()=>{
    const saveStore = useSaveStore()
    const lineStateStore = useLineStateStore()
    const cs = useConfigStore()
    function renderEmphasizesForRingLines(ctx:CvsContext, range:Line[]){
        const targets:{color:string, pos:Coord}[] = []
        saveStore.save?.lines.forEach(line=>{
            if(!range.some(r=>r.id===line.id))
                return
            if(isRing(line)){
                const pt = saveStore.getPtById(line.pts[0])
                if(pt)
                    targets.push({pos:pt.pos, color:lineStateStore.getLineActualColor(line)})
            }
        })
        const radius = cs.config.ptStaSize*2
        targets.forEach(t=>{
            renderEmphasizeSingle(ctx, t.pos, t.color, radius)
        })
    }
    function renderEmphasizeSingle(ctx:CvsContext, coord:Coord, color:string, radius:number){
        ctx.beginPath()
        ctx.arc(...coord, radius, 0, 2*Math.PI)
        ctx.strokeStyle = cs.config.bgColor
        ctx.lineWidth = 10
        ctx.stroke()
        ctx.strokeStyle = color
        ctx.lineWidth = 5
        ctx.stroke()
    }
    return { renderEmphasizesForRingLines }
})