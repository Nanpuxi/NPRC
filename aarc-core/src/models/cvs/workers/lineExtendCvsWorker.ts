// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useColorProcStore } from "aarc-core/models/stores/utils/colorProcStore";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useLineExtendStore } from "aarc-core/models/stores/saveDerived/saveDerivedDerived/lineExtendStore";
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore";
import { drawCross } from "aarc-core/utils/drawUtils/drawCross";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { Coord } from "aarc-core/models/coord";

export const useLineExtendCvsWorker = defineStore('lineExtendCvsWorker', ()=>{
    const { enumerateLineExtendBtns } = useLineExtendStore()
    const { colorProcLineExtend } = useColorProcStore()
    const lineStateStore = useLineStateStore()
    const cs = useConfigStore()
    function renderLineExtend(ctx:CvsContext){
        enumerateLineExtendBtns((eb)=>{
            const lineColor = lineStateStore.getLineActualColorById(eb.lineId)
            let extendColor = colorProcLineExtend.convert(lineColor)
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(...eb.rootPos)
            ctx.lineTo(...eb.btnPos)
            ctx.lineWidth = cs.config.lineWidth * 0.6 * eb.lineWidthRatio
            ctx.strokeStyle = extendColor
            ctx.stroke()

            ctx.beginPath()
            const staRadius = (cs.config.ptStaSize + cs.config.ptStaLineWidth/2) * eb.lineWidthRatio
            ctx.arc(...eb.btnPos, staRadius, 0, 2*Math.PI)
            ctx.fillStyle = extendColor
            ctx.fill()
            
            drawCross(ctx, {
                dir: 'vertical',
                pos: eb.btnPos,
                armLength: cs.config.ptStaSize * 0.6 * eb.lineWidthRatio,
                repetitions: [{
                    armWidth: cs.config.ptStaLineWidth/2,
                    color: 'white'
                }]
            })
            const textPos = [...eb.btnPos] as Coord
            textPos[1] += staRadius * 1.5
            ctx.textAlign = 'center'
            ctx.textBaseline = 'top'
            ctx.font = {
                font: cs.config.staNameSubFont,
                fontSize: cs.config.staNameSubFontSize * eb.lineWidthRatio
            }
            ctx.lineJoin = 'round'
            ctx.lineWidth = cs.config.staNameSubFontSize * 0.3
            ctx.strokeStyle = cs.config.bgColor
            ctx.strokeText('点击或拖动', ...textPos)
            ctx.fillText('点击或拖动', ...textPos)
        })
    }
    return { renderLineExtend }
})