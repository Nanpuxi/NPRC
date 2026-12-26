// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPointDir, ControlPointLinkType, ControlPointRunningDir, ControlPointSta } from "aarc-core/models/save"
import { Coord } from "aarc-core/models/coord"
import { coordTwinShrink } from "aarc-core/utils/coordUtils/coordMath"
import { autoDash } from "aarc-core/utils/drawUtils/autoDash"
import { computeCrossStrokes, CrossStroke } from "aarc-core/utils/drawUtils/drawCross"
import { resolveRunningDirection } from "aarc-core/utils/ptUtils/runningDirection"
import { StaCanvas, StaClusterInfo, StaClusterLayeredCanvas, StaLinkInfo, StaLinkLayeredCanvas, StaPaint, StaPointInfo, StaRelatedLineInfo, StaRenderFrameContext, StationStyle } from "./types"

interface CrossRepetition {
    armWidth: number
    color: StaPaint
}

function emitCross(ctx: StaCanvas, strokes: CrossStroke[], repetitions: CrossRepetition[]){
    ctx.lineCap = 'round'
    repetitions.forEach(r=>{
        ctx.beginPath()
        strokes.forEach(s=>{
            ctx.moveTo(s.from[0], s.from[1])
            ctx.lineTo(s.to[0], s.to[1])
        })
        ctx.lineWidth = r.armWidth
        ctx.strokeStyle = r.color
        ctx.stroke()
    })
}

/** 语义同 utils/lineUtils/isLineFamily（样式只见信息结构，不持 Line 对象） */
function isRelatedLineFamily(lines: StaRelatedLineInfo[]){
    if(lines.length <= 1)
        return true
    let onlyId = -1
    for(const l of lines){
        const realId = l.parent || l.id
        if(onlyId === -1)
            onlyId = realId
        else if(onlyId !== realId)
            return false
    }
    return true
}

function emitRunningArrow(info: StaPointInfo, ctx: StaCanvas, radius: number, bgColor: string){
    const length = radius * info.size
    for(const line of info.relatedLines){
        //先判 runningDir 再读 tangent：tangent 是惰性 getter（formal 点扫描），
        //未设置运行方向时不许求值，保持"样式不读取则零开销"的设计
        if(line.runningDir !== ControlPointRunningDir.forward && line.runningDir !== ControlPointRunningDir.reverse)
            continue
        const dir = resolveRunningDirection(line.tangent, line.runningDir)
        if(!dir)
            continue
        const baseX = info.pos[0] - dir[0] * length * 0.65
        const baseY = info.pos[1] - dir[1] * length * 0.65
        const halfWidth = length * 0.45
        ctx.beginPath()
        ctx.moveTo(info.pos[0] + dir[0] * length, info.pos[1] + dir[1] * length)
        ctx.lineTo(baseX - dir[1] * halfWidth, baseY + dir[0] * halfWidth)
        ctx.lineTo(baseX + dir[1] * halfWidth, baseY - dir[0] * halfWidth)
        ctx.closePath()
        ctx.fillStyle = info.sta === ControlPointSta.sta
            ? { $colorRef: 'line', lineId: line.id }
            : bgColor
        ctx.fill()
    }
}

/**
 * 内置默认车站样式：原 pointCvsWorker.renderPoint / clusterCvsWorker.renderClusters
 * 绘制体的逐行移植（docs/diy-sta-style/changelog.md 第 6 节步骤 3）。
 * FOB 简化、视口剔除、"无车站线型"自动改写、签名缓存等留在宿主 worker，不进样式。
 * 团级 palette ref 声明 clusterRule:'all'（2026-10-18 Batch B 行为增强，文档 8.3-2）：
 * 全成员点全淡化时团色应用淡化映射；carpet 的 bg 挖空层保持字符串色值（擦除语义不淡化）。
 */
export const defaultStaStyle: StationStyle = {
    id: 'default',
    displayName: '默认样式',
    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext){
        const p = frame.palette
        const isSta = info.sta === ControlPointSta.sta
        const lines = info.relatedLines
        if(!isSta && lines.length > 0 && lines.every(l=>l.locked))
            return //所属线路全部锁定时，不渲染十字点
        if(!isSta || info.active){
            let markSize = p.bareSize * info.size
            let markWidth = p.bareLineWidth * info.size
            let mark: StaPaint = { $colorRef: 'palette', key: 'mark' }
            if(info.active){
                markSize *= 2.2
                markWidth *= 1.6
                mark = { $colorRef: 'palette', key: 'markActive' }
            }
            const repetitions: CrossRepetition[] = [
                {
                    armWidth: markWidth*2,
                    //背景挖空层：直接字符串色值，不走 palette 引用（擦除语义不参与淡化，文档第 3 节）
                    color: p.bg
                },
                {
                    armWidth: markWidth,
                    color: mark
                }
            ]
            if(info.free){
                //free点绘制两个十字，其中一个为空心十字，仅画外侧一部分
                //背景层与实体层各自统一绘制，避免一个十字的实体覆盖另一个十字的背景
                repetitions.forEach(r=>{
                    emitCross(ctx, computeCrossStrokes({ pos: info.pos, angleDeg: 0, armLength: markSize, hollowGap: markSize*0.85 }), [r])
                    emitCross(ctx, computeCrossStrokes({ pos: info.pos, angleDeg: 45, armLength: markSize }), [r])
                })
            }else{
                const dir = info.dir === ControlPointDir.incline ? 'incline' as const : 'vertical' as const
                emitCross(ctx, computeCrossStrokes({ pos: info.pos, dir, armLength: markSize }), repetitions)
            }
        }
        if(isSta){
            const arcRadius = p.staSize * info.size
            const lineWidth = p.staLineWidth * info.size
            if(lines.length > 0 && isRelatedLineFamily(lines) && !info.active){
                const primary = lines.find(l => !l.parent) ?? lines[0]
                ctx.strokeStyle = { $colorRef: 'line', lineId: primary.id }
            }else{
                //非线路族 sta（单点换乘站/无线 sta）：描边走换乘描边色（config.ptStaExchangeLineColor，
                //ColorsConfig"换乘描边"），bg 垫圆挖空保持；active 态仍用 markActive 选中高亮
                ctx.strokeStyle = info.active
                    ? { $colorRef: 'palette', key: 'markActive' }
                    : { $colorRef: 'palette', key: 'exchange' }
                ctx.beginPath()
                ctx.fillStyle = p.bg
                ctx.arc(info.pos[0], info.pos[1], arcRadius + lineWidth, 0, 2*Math.PI)
                ctx.fill()
            }
            ctx.beginPath()
            ctx.lineWidth = lineWidth
            ctx.fillStyle = { $colorRef: 'palette', key: 'staFill' }
            ctx.arc(info.pos[0], info.pos[1], arcRadius, 0, 2*Math.PI)
            ctx.fill()
            ctx.stroke()
        }
        emitRunningArrow(info, ctx, p.staSize * 0.9, p.bg)
    },
    drawCluster(info: StaClusterInfo, slots: StaClusterLayeredCanvas, frame: StaRenderFrameContext){
        const p = frame.palette
        const size = info.maxStaSize
        const paintOutline = (ctx: StaCanvas, w: number, color: StaPaint, mustFill?: boolean)=>{
            if(!info.ill){
                ctx.beginPath()
                ctx.moveTo(info.outline[0][0], info.outline[0][1])
                for(let i=1;i<info.outline.length;i++){
                    ctx.lineTo(info.outline[i][0], info.outline[i][1])
                }
                ctx.closePath()
                ctx.lineWidth = w
                ctx.strokeStyle = color
                ctx.stroke()
                if(mustFill){
                    ctx.fillStyle = color
                    ctx.fill()
                }
            }else{
                //退化团：圆点兜底（半径 = 层宽/2），复刻现状
                ctx.beginPath()
                ctx.arc(info.outline[0][0], info.outline[0][1], w/2, 0, Math.PI*2)
                ctx.fillStyle = color
                ctx.fill()
            }
        }
        if(frame.transparentMode){
            const carpet = slots.carpet
            carpet.globalAlpha = 0.7
            paintOutline(carpet, (p.staSize + p.staLineWidth) * size * 2, { $colorRef: 'palette', key: 'exchange', clusterRule: 'all' })
            carpet.globalAlpha = 1
            return
        }
        paintOutline(slots.carpet, (p.staSize + p.staLineWidth) * size * 2, p.bg)
        paintOutline(slots.body, ((p.staSize * 2) + p.staLineWidth) * size, { $colorRef: 'palette', key: 'exchange', clusterRule: 'all' })
        paintOutline(slots.core, ((p.staSize * 2) - p.staLineWidth) * size, { $colorRef: 'palette', key: 'staFill', clusterRule: 'all' }, true)
        //运行方向箭头绘于 top 槽（2026-10-31）：在链接 core 之后回放，
        //避免被连线末端线芯盖住（此前绘于 core 槽）
        for(const pt of info.pts)
            emitRunningArrow(pt, slots.top, p.staSize, p.bg)
        if(info.isFromLink && slots.linkMark){
            paintOutline(slots.linkMark, p.staLineWidth * size / 3, { $colorRef: 'palette', key: 'linkMark', clusterRule: 'all' })
        }
    },
    drawLink(info: StaLinkInfo, slots: StaLinkLayeredCanvas, frame: StaRenderFrameContext){
        //原 pointLinkCvsWorker.renderLink 的逐行移植（2026-10-23 样式化）：
        //色值/宽度全部取自 frame.palette；视口剔除与尺寸倍率计算留在宿主 worker
        const p = frame.palette
        const sizeRatio = info.sizeRatio
        const [pos0, pos1] = info.pts
        if(info.type === ControlPointLinkType.fat){
            const bodyLineWidth = p.staLineWidth*3.5
            const carpet = slots.carpet
            carpet.beginPath()
            carpet.lineWidth = (bodyLineWidth+p.staLineWidth)*sizeRatio
            carpet.strokeStyle = p.bg
            carpet.moveTo(pos0[0], pos0[1])
            carpet.lineTo(pos1[0], pos1[1])
            carpet.stroke()
            const body = slots.body
            body.beginPath()
            body.lineWidth = bodyLineWidth*sizeRatio
            body.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
            body.moveTo(pos0[0], pos0[1])
            body.lineTo(pos1[0], pos1[1])
            body.stroke()
            const core = slots.core
            core.beginPath()
            core.lineWidth = (bodyLineWidth-2*p.staLineWidth)*sizeRatio
            core.strokeStyle = { $colorRef: 'palette', key: 'staFill' }
            core.moveTo(pos0[0], pos0[1])
            core.lineTo(pos1[0], pos1[1])
            core.stroke()
            return
        }
        const lineWidth = p.staLineWidth * sizeRatio
        const carpetLineWidth = lineWidth * 2
        let pt0Pos: Coord = pos0, pt1Pos: Coord = pos1
        if(info.type !== ControlPointLinkType.thin){
            //dot/dotCover/cluster：端点收缩（sta 端按各端自身的团内最大尺寸 + 线宽余量）
            const pt0SizeRatio = info.staEnds[0] ? info.endSizes[0] : 0
            const pt1SizeRatio = info.staEnds[1] ? info.endSizes[1] : 0
            const shrinkUnit = p.staSize + p.staLineWidth*0.5
            const pt0ShrinkValue = pt0SizeRatio * shrinkUnit + carpetLineWidth*0.5
            const pt1ShrinkValue = pt1SizeRatio * shrinkUnit + carpetLineWidth*0.5
            pt0Pos = coordTwinShrink(pos1, pos0, pt0ShrinkValue)
            pt1Pos = coordTwinShrink(pos0, pos1, pt1ShrinkValue)
        }
        const carpet = slots.carpet
        carpet.beginPath()
        carpet.lineWidth = carpetLineWidth
        carpet.strokeStyle = p.bg
        carpet.lineCap = 'round'
        carpet.moveTo(pt0Pos[0], pt0Pos[1])
        carpet.lineTo(pt1Pos[0], pt1Pos[1])
        carpet.stroke()
        const body = slots.body
        body.beginPath()
        if(info.type === ControlPointLinkType.thin){
            body.lineWidth = p.staLineWidth * sizeRatio
            body.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
            body.moveTo(pos0[0], pos0[1])
            body.lineTo(pos1[0], pos1[1])
            body.stroke()
        }else{
            //dot/dotCover/cluster：收缩端点 + 自动虚线
            const dash = autoDash(pt0Pos, pt1Pos, lineWidth, lineWidth*2)
            body.moveTo(pt0Pos[0], pt0Pos[1])
            body.lineTo(pt1Pos[0], pt1Pos[1])
            body.lineWidth = lineWidth
            body.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
            body.lineCap = 'round'
            body.setLineDash(dash)
            body.stroke()
            body.setLineDash([])
        }
    },
    meta(){
        // default 的剔除/命中外扩沿用宿主 worker 现有公式，不覆写
        return {}
    }
}
