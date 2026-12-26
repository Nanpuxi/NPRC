// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useDiscardAreaStore } from "aarc-core/models/stores/discardAreaStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";

export const useDiscardAreaCvsWorker = defineStore('discardAreaCvsWorker',()=>{
    const discardAreaStore = useDiscardAreaStore()
    function renderDiscardArea(ctx:CvsContext){
        const status = discardAreaStore.discarding
        if(status == 'no')
            return
        const {poly, origin, size} = discardAreaStore.getDiscardAreaInfo()
        if(poly.length<3)
            return
        ctx.beginPath()
        ctx.fillStyle = status == 'active' ? '#ff0000' : '#ffcccc'
        ctx.globalAlpha = 0.5
        ctx.moveTo(...poly[0])
        for(let i=1; i<poly.length; i++){
            ctx.lineTo(...poly[i])
        }
        ctx.fill()
        ctx.globalAlpha = 1

        const [ox, oy] = origin
        const fontSize = size/6
        const margin = size/12
        ctx.font = {font:'sans-serif', fontSize}
        ctx.fillStyle = 'red'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillText('拖到此处', ox+margin, oy+margin)
        ctx.fillText('删除', ox+margin, oy+fontSize + margin*2)
    }
    return { renderDiscardArea }
})