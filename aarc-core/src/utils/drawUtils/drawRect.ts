// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { QuadCoord, RectCoord } from "aarc-core/models/coord"
import { CvsContext } from "aarc-core/models/cvs/common/cvsContext"

export function drawRect(ctx:CvsContext, rect:RectCoord, strokeColor?:string, lineWidth?:number){
    const [x, y] = rect[0]
    const [xr, yb] = rect[1]
    const w = xr - x
    const h = yb - y
    ctx.strokeStyle = strokeColor ?? 'black'
    ctx.lineWidth = lineWidth ?? 1.5
    ctx.strokeRect(x, y, w, h)
}

function traceQuadPath(ctx:CvsContext, quad:QuadCoord){
    ctx.beginPath()
    ctx.moveTo(quad[0][0], quad[0][1])
    for(let i=1;i<4;i++)
        ctx.lineTo(quad[i][0], quad[i][1])
    ctx.closePath()
}

export function drawQuad(ctx:CvsContext, quad:QuadCoord, strokeColor?:string, lineWidth?:number){
    ctx.strokeStyle = strokeColor ?? 'black'
    ctx.lineWidth = lineWidth ?? 1.5
    traceQuadPath(ctx, quad)
    ctx.stroke()
}

export function fillQuad(ctx:CvsContext, quad:QuadCoord, fillColor:string){
    ctx.fillStyle = fillColor
    traceQuadPath(ctx, quad)
    ctx.fill()
}