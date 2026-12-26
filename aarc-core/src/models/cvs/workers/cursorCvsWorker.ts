// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useEnvStore } from "aarc-core/models/stores/envStore"
import { defineStore, storeToRefs } from "pinia"
import { CvsContext } from "../common/cvsContext"

export const useCursorCvsWorker = defineStore('cursorCvsWorker', ()=>{
    const cs = useConfigStore()
    const envStore = useEnvStore()
    const { cursorPos } = storeToRefs(envStore)
    let angleNow = 0;
    function renderCursor(ctx: CvsContext, stronger?:boolean) {
        ctx.lineCap = 'round'
        if (!cursorPos.value)
            return;
        let w = cs.config.cursorLineWidth
        let r = cs.config.cursorSize
        if(stronger){
            w *= 2
            r *= 1.5
        }
        renderCursorLayer(ctx, cursorPos.value[0], cursorPos.value[1], r, angleNow, 'white', w * 2)
        renderCursorLayer(ctx, cursorPos.value[0], cursorPos.value[1], r, angleNow, 'black', w)
        angleNow += 0.1
        if(angleNow>2*Math.PI)
            angleNow = 0
    }
    function renderCursorLayer(ctx:CvsContext, x:number, y:number, radius:number, angle:number, style:string, lineWidth:number){
        ctx.strokeStyle = style
        ctx.lineWidth = lineWidth
        ctx.beginPath()
        ctx.arc(x, y, radius, angle, angle+Math.PI/2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y, radius, angle + Math.PI, angle+Math.PI*3/2)
        ctx.stroke()
    }
    return { renderCursor }
})