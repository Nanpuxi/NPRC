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
import { AdsRenderType } from "aarc-core/app/localConfig/exportLocalConfig";
import { getCoreConfig } from "aarc-core/app/coreConfig";

export const useAdsCvsWorker = defineStore('adsCvsWorker',()=>{
    const saveStore = useSaveStore()
    function renderAds(ctx:CvsContext, type?:AdsRenderType){
        if(!type || type == 'no')
            return
        const { adsTextLess, adsTextMore } = getCoreConfig()
        const h = saveStore.cvsHeight
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.globalAlpha = 0.5
        ctx.fillStyle = 'black'
        const fontSize = Math.max(saveStore.cvsWidth/70, 28)
        ctx.font = {fontSize: fontSize, font:'sans-serif'}
        const margin = fontSize/3
        if(type == 'less'){
            if(adsTextLess)            
                ctx.fillText(adsTextLess, margin, h-margin)
        }else if(type == 'more'){
            if(adsTextMore)
                ctx.fillText(adsTextMore, margin, h-margin)
        }
        ctx.globalAlpha = 1
    }
    return {
        renderAds
    }
})