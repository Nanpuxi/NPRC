// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useSelectionStore } from "aarc-core/models/stores/selectionStore";
import { useEnvStore } from "aarc-core/models/stores/envStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { buildConnectedGraph } from "aarc-core/utils/coordUtils/coordGraph";
import { Coord } from "aarc-core/models/coord";
import { coordAdd } from "aarc-core/utils/coordUtils/coordMath";
import { drawCross } from "aarc-core/utils/drawUtils/drawCross";
import { useConfigStore } from "aarc-core/models/stores/configStore";

export const useSelectionCvsWorker = defineStore('selectionCvsWorker', ()=>{
    const selStore = useSelectionStore()
    const envStore = useEnvStore()
    const cs = useConfigStore()
    function renderSelection(ctx:CvsContext){
        const cursor = selStore.selCursor

        // 画涂抹范围
        if(selStore.enabled && cursor){
            let brushColor = 'gray'
            if(selStore.working)
                brushColor = selStore.mode == 'add' ? 'green' : 'palevioletred'
            const r = selStore.getBrushRadius()
            ctx.beginPath()
            ctx.globalAlpha = 1
            ctx.arc(...cursor, r, 0, 2 * Math.PI)
            ctx.lineWidth = 2
            ctx.strokeStyle = brushColor
            ctx.stroke()
            ctx.globalAlpha = 0.3
            ctx.fillStyle = brushColor,
            ctx.fill()
            ctx.globalAlpha = 1
        }

        // 画选中项目标记
        if(selStore.selected.size > 0){
            const coords: Coord[] = []
            selStore.selected.forEach(x=>{
                let isActive = x===envStore.activePt || x===envStore.activeTextTag
                let c = x.pos
                if(!isActive && selStore.draggingDelta){
                    c = coordAdd(x.pos, selStore.draggingDelta)
                }
                coords.push(c)
            })
            
            const now = Date.now()
            let phase = now % 1000
            let strong = phase <= 100 || (phase > 200 && phase <= 300)
            ctx.globalAlpha = strong ? 0.6 : 0.2
            const density = 0.4 * Math.exp(-0.05 * coords.length)
            // 超过200个点：不画那些花里胡哨的网状线，避免卡死
            const edges = coords.length > 200 ? [] : buildConnectedGraph(coords, 0, density)
            ctx.lineWidth = 6
            ctx.strokeStyle = 'black'
            ctx.beginPath()
            for(const e of edges){
                ctx.moveTo(...e[0])
                ctx.lineTo(...e[1])
            }
            ctx.stroke()
            for(const c of coords){
                drawCross(ctx, {
                    pos: c,
                    dir: 'vertical',
                    armLength: cs.config.ptBareSize * 1.6,
                    repetitions:[
                        {
                            armWidth: cs.config.ptBareLineWidth * 5,
                            color: 'white'
                        },
                        {
                            armWidth: cs.config.ptBareLineWidth * 2,
                            color: 'black'
                        }
                    ]
                })
            }
            ctx.globalAlpha = 1
        }
    }
    return {
        renderSelection
    }
})