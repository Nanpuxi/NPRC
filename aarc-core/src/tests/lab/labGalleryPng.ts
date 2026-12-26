// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'
import * as path from 'node:path'
import type { SKRSContext2D } from '@napi-rs/canvas'
import { StaCanvasRecorder, replayStaInstructions } from 'aarc-core/models/cvs/staStyle/adapters'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import {
    StaClusterInfo, StaInstruction, StaLinkInfo, StaPointInfo, StaRenderFrameContext,
    isStaDeferRecording, isStaNoneRecording
} from 'aarc-core/models/cvs/staStyle/types'
import { StaStyleScene } from 'aarc-core/models/cvs/staStyle/sceneCollect'
import {
    resolveStaStyleSamplePaint, sampleFrame, staStyleSamplePalette,
    staStyleSamplePointScenarios, staStyleSampleClusterScenarios, staStyleSampleLinkScenarios
} from 'aarc-core/models/cvs/staStyle/samples'
import { LabSceneRecordings, LabSlotsRec, LabStyleReport, localSessionFactory } from './staStyleLabDriver'
import { registerLabCjkFont } from './labCjkFont'
import {
    recordStaStyleAvatar, replayStaStyleAvatar, staStyleAvatarSize
} from 'aarc-core/models/cvs/staStyle/avatar'

/**
 * 样式 lab 的 PNG 画廊渲染（docs/diy-sta-style/ai-authoring.md 第 5 节"视觉回环"）：
 * 把 lab 报告的全部场景画到一张网格图里，供 agent 读图自证 / 人类快速目检。
 * @napi-rs/canvas 为 lab 专用 devDependency，动态 import——仅在 STASTYLE_LAB_PNG
 * 开启时加载（models 层绝不引用，浏览器构建不受影响）。
 * defer 槽位按宿主语义替换为 default 录制（画廊展示 = 编辑器实际所见）；none 画空。
 */

const cellW = 160
const cellH = 176
const labelH = 16
const cols = 6
/** 逻辑坐标 → 像素 */
const scale = 3

/** defer → default 录制（宿主语义）；none → 空；其余原样 */
function materializePointRec(intrs: StaInstruction[], infoIdx: number): StaInstruction[] {
    if (isStaDeferRecording(intrs)) {
        const r = new StaCanvasRecorder()
        defaultStaStyle.drawPoint(staStyleSamplePointScenarios[infoIdx].info, r, sampleFrame())
        return r.instructions
    }
    if (isStaNoneRecording(intrs))
        return []
    return intrs
}

function materializeSlots(slots: LabSlotsRec, kind: 'cluster' | 'link', infoIdx: number): StaInstruction[][] {
    const frame = sampleFrame()
    const def = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
    if (kind === 'cluster')
        defaultStaStyle.drawCluster(staStyleSampleClusterScenarios[infoIdx].info, def, frame)
    else
        defaultStaStyle.drawLink?.(staStyleSampleLinkScenarios[infoIdx].info, def, frame)
    const pick = (rec: StaInstruction[] | undefined, defRec: StaCanvasRecorder): StaInstruction[] => {
        if (isStaDeferRecording(rec))
            return defRec.instructions
        if (isStaNoneRecording(rec))
            return []
        return rec ?? defRec.instructions
    }
    const out = [pick(slots.carpet, def.carpet), pick(slots.body, def.body), pick(slots.core, def.core)]
    if (kind === 'cluster'){
        out.push(pick(slots.linkMark, def.linkMark))
        //top 顶层标记槽（2026-10-31 四层协议）：链接 core 之后
        out.push(pick(slots.top, def.top))
    }
    return out
}

interface Cell {
    title: string
    /** 逻辑中心（cell 居中用） */
    center: [number, number]
    recs?: StaInstruction[][]
    error?: string
}

function buildCells(report: LabStyleReport): Cell[] {
    const cells: Cell[] = []
    report.points.forEach((u, i) => {
        const info = staStyleSamplePointScenarios[i].info
        cells.push(u.error
            ? { title: `pt:${u.name}`, center: info.pos, error: u.error }
            : { title: `pt:${u.name}`, center: info.pos, recs: [materializePointRec(u.value!, i)] })
    })
    for (const f of report.clusterFrames) {
        if (f.frameName === 'exporting')
            continue //导出帧与 normal 视觉差异通常为零，PNG 只画 normal/transparent
        f.units.forEach((u, i) => {
            const info = staStyleSampleClusterScenarios[i].info
            const center: [number, number] = [(info.bbox[0] + info.bbox[2]) / 2, (info.bbox[1] + info.bbox[3]) / 2]
            cells.push(u.error
                ? { title: `cl:${u.name}@${f.frameName}`, center, error: u.error }
                : { title: `cl:${u.name}@${f.frameName}`, center, recs: materializeSlots(u.value!, 'cluster', i) })
        })
    }
    report.links.forEach((u, i) => {
        const info = staStyleSampleLinkScenarios[i].info
        const center: [number, number] = [(info.pts[0][0] + info.pts[1][0]) / 2, (info.pts[0][1] + info.pts[1][1]) / 2]
        cells.push(u.error
            ? { title: `lk:${u.name}`, center, error: u.error }
            : { title: `lk:${u.name}`, center, recs: materializeSlots(u.value!, 'link', i) })
    })
    return cells
}

/** 渲染 lab 报告为一张 PNG 画廊图并写入 outPath（自动建目录） */
export async function renderLabGalleryPng(report: LabStyleReport, outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const cells = buildCells(report)
    const rows = Math.ceil(cells.length / cols)
    const titleH = 24
    const canvas = new Canvas(cols * cellW, rows * cellH + titleH)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = staStyleSamplePalette.bg
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#333333'
    ctx.font = '14px sans-serif'
    ctx.fillText(`${report.displayName} (#${report.id})`, 6, 17)

    cells.forEach((cell, i) => {
        const ox = (i % cols) * cellW
        const oy = Math.floor(i / cols) * cellH + titleH
        ctx.save()
        ctx.beginPath()
        ctx.rect(ox, oy, cellW, cellH)
        ctx.clip()
        ctx.strokeStyle = '#dddddd'
        ctx.strokeRect(ox + 0.5, oy + 0.5, cellW - 1, cellH - 1)
        ctx.font = '11px sans-serif'
        ctx.fillStyle = '#666666'
        ctx.fillText(cell.title, ox + 4, oy + 12)
        if (cell.error) {
            ctx.fillStyle = '#cc0000'
            wrapFillText(ctx, cell.error, ox + 4, oy + labelH + 14, cellW - 8, 13)
        } else if (cell.recs) {
            const cx = ox + cellW / 2
            const cy = oy + labelH + (cellH - labelH) / 2
            const cvs = new CvsContext(new CvsBlock(scale,
                cell.center[0] * scale - cx, cell.center[1] * scale - cy,
                ctx as unknown as CanvasRenderingContext2D))
            for (const rec of cell.recs)
                replayStaInstructions(rec, cvs, resolveStaStyleSamplePaint)
        }
        ctx.restore()
    })
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
}

// ===== 资源头像渲染（与浏览器上传缩略图同一场景/回放路径：staStyle/avatar.ts）=====

/** 用本地会话录制头像场景并渲染正方形 PNG（gallery/<name>@avatar.png） */
export async function renderLabAvatarPng(code: string, outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const canvas = new Canvas(staStyleAvatarSize, staStyleAvatarSize)
    const { scene, rec } = await recordStaStyleAvatar(code, { sessionFactory: localSessionFactory })
    replayStaStyleAvatar(scene, rec, canvas.getContext('2d') as unknown as CanvasRenderingContext2D)
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
}

function wrapFillText(ctx: SKRSContext2D, text: string, x: number, y: number, maxW: number, lineH: number) {
    let line = ''
    let yy = y
    for (const ch of text) {
        line += ch
        if (line.length * 7 > maxW) {
            ctx.fillText(line, x, yy)
            line = ''
            yy += lineH
        }
    }
    if (line)
        ctx.fillText(line, x, yy)
}

// ===== 实战存档整幅回放（ai-authoring.md 3.2"实战数据渲染"）=====

/** defer/缺失（单元错误）→ default 录制；none → 空（与 recordStaStyleSamples 同语义） */
function materializeScenePointRec(intrs: StaInstruction[] | undefined, info: StaPointInfo, frame: StaRenderFrameContext): StaInstruction[] {
    if (intrs && isStaNoneRecording(intrs))
        return []
    if (intrs && !isStaDeferRecording(intrs))
        return intrs
    const r = new StaCanvasRecorder()
    defaultStaStyle.drawPoint(info, r, frame)
    return r.instructions
}

function materializeSceneSlots(slots: LabSlotsRec | undefined, kind: 'cluster' | 'link',
    info: StaClusterInfo | StaLinkInfo, frame: StaRenderFrameContext): StaInstruction[][] {
    const def = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
    if (kind === 'cluster')
        defaultStaStyle.drawCluster(info as StaClusterInfo, def, frame)
    else
        defaultStaStyle.drawLink?.(info as StaLinkInfo, def, frame)
    const pick = (r: StaInstruction[] | undefined, defRec: StaCanvasRecorder): StaInstruction[] => {
        if (!r || isStaDeferRecording(r))
            return defRec.instructions
        if (isStaNoneRecording(r))
            return []
        return r
    }
    const out = [pick(slots?.carpet, def.carpet), pick(slots?.body, def.body), pick(slots?.core, def.core)]
    if (kind === 'cluster'){
        out.push(pick(slots?.linkMark, def.linkMark))
        //top 顶层标记槽（2026-10-31 四层协议）：链接 core 之后
        out.push(pick(slots?.top, def.top))
    }
    return out
}

/**
 * 实战存档整幅 PNG：线路底衬（简化画法：formal 折线 + 实际色，无转角弧/线型样式）
 * + 点/团/链接录制按 renderMainCvs 层序在真实坐标回放。供 agent 读图自证"实战"效果。
 * 单元错误的场景以 default 兜底绘制并叠加红色 ERR 标记。
 */
export async function renderLabScenePng(title: string, scene: StaStyleScene, rec: LabSceneRecordings, outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const titleH = 24
    const scale = Math.min(1, 2048 / scene.cvsWidth, 2048 / scene.cvsHeight)
    const w = Math.max(1, Math.round(scene.cvsWidth * scale))
    const h = Math.max(1, Math.round(scene.cvsHeight * scale))
    const canvas = new Canvas(w, h + titleH)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = scene.palette.bg
    ctx.fillRect(0, 0, w, h + titleH)
    ctx.fillStyle = '#333333'
    ctx.font = '14px sans-serif'
    ctx.fillText(title, 6, 17)
    const cvs = new CvsContext(new CvsBlock(scale, 0, -titleH, ctx as unknown as CanvasRenderingContext2D))
    const frame = scene.frame

    //层序与 renderMainCvs 一致（含样式声明的 clusterZOrder，2026-10-27）：
    //over（缺省）= 线路底衬 → 点 → 团/链槽位（四层协议含 top）；under = 团/链槽位 → 线路底衬 → 点
    const ptRecs = rec.points.map(u => materializeScenePointRec(u.value, u.info, frame))
    const clRecs = rec.clusters.map(u => materializeSceneSlots(u.value, 'cluster', u.info, frame))
    const lkRecs = rec.links.map(u => materializeSceneSlots(u.value, 'link', u.info, frame))
    const drawLineUnderlay = () => {
        //线路底衬：仅作空间参考（真实渲染见页面实战模式的 renderMainCvs 整帧）
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        for (const l of scene.lines) {
            if (l.coords.length === 0)
                continue
            ctx.strokeStyle = l.color
            ctx.lineWidth = l.width * scale
            ctx.beginPath()
            ctx.moveTo(l.coords[0][0] * scale, l.coords[0][1] * scale + titleH)
            for (let i = 1; i < l.coords.length; i++)
                ctx.lineTo(l.coords[i][0] * scale, l.coords[i][1] * scale + titleH)
            ctx.stroke()
        }
    }
    const drawPoints = () => {
        ptRecs.forEach((r, i) => replayStaInstructions(r, cvs, scene.points[i].resolve))
    }
    const drawClustersAndLinks = () => {
        //团carpet → 链carpet → 团body → 链body → 团core(+linkMark) → 链core → 团top
        for (let slot = 0; slot < 3; slot++) {
            clRecs.forEach((r, i) => replayStaInstructions(r[slot], cvs, scene.clusters[i].resolve))
            lkRecs.forEach((r, i) => replayStaInstructions(r[slot], cvs, scene.links[i].resolve))
            if (slot === 2)
                clRecs.forEach((r, i) => replayStaInstructions(r[3], cvs, scene.clusters[i].resolve))
        }
        //top 顶层标记槽（2026-10-31 四层协议）：在链 core 之后整体回放
        clRecs.forEach((r, i) => replayStaInstructions(r[4], cvs, scene.clusters[i].resolve))
    }
    if (rec.clusterZOrder === 'under') {
        drawClustersAndLinks()
        drawLineUnderlay()
        drawPoints()
    } else {
        drawLineUnderlay()
        drawPoints()
        drawClustersAndLinks()
    }

    //单元错误标记：红点 + ERR（录制已按 default 兜底，此处提示该单元脚本抛错/校验失败）
    const markErr = (lx: number, ly: number) => {
        const x = lx * scale
        const y = ly * scale + titleH
        ctx.fillStyle = '#cc0000'
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, 2 * Math.PI)
        ctx.fill()
        ctx.font = '11px sans-serif'
        ctx.fillText('ERR', x + 7, y + 4)
    }
    rec.points.forEach(u => { if (u.error) markErr(u.info.pos[0], u.info.pos[1]) })
    rec.clusters.forEach(u => {
        if (u.error)
            markErr((u.info.bbox[0] + u.info.bbox[2]) / 2, (u.info.bbox[1] + u.info.bbox[3]) / 2)
    })
    rec.links.forEach(u => {
        if (u.error)
            markErr((u.info.pts[0][0] + u.info.pts[1][0]) / 2, (u.info.pts[0][1] + u.info.pts[1][1]) / 2)
    })

    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
}
