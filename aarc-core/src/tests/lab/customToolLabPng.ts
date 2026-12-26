// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'
import * as path from 'node:path'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { Save } from 'aarc-core/models/save'
import { getStaPalette } from 'aarc-core/models/cvs/staStyle/collect'
import {
    LabToolCtxFactory, LabToolPhase, LabToolReport, runCustomToolLab
} from './customToolLabDriver'
import { registerLabCjkFont } from './labCjkFont'

/**
 * 自定义工具 lab 的画廊 PNG（CUSTOMTOOL_LAB_PNG=1 时启用）：
 * 用真实 CvsContext（@napi-rs/canvas）跑 runCustomToolLab——校验与出图同一次
 * 驱动，主画布/active 画布各出一张整幅 PNG（简化底衬：线路折线 + 站点 + 站名，
 * active 图叠加选中高亮圈），emitFile/返回 files 的文件落盘到
 * gallery/files-<name>/。供 agent 读图自证 / 人类目检。
 * @napi-rs/canvas 为 lab 专用 devDependency，动态 import——仅在 PNG 模式加载。
 */

interface PhaseCanvas {
    phase: LabToolPhase
    canvas: import('@napi-rs/canvas').Canvas
}

/** 简化底衬：线路折线（实际色/宽）+ 站点圆点 + 站名；active 相叠加激活/选中红圈 */
function drawUnderlay(ctx2d: import('@napi-rs/canvas').SKRSContext2D, save: Save,
    scale: number, titleH: number, phase: LabToolPhase) {
    const palette = getStaPalette()
    ctx2d.fillStyle = palette.bg
    ctx2d.fillRect(0, 0, ctx2d.canvas.width, ctx2d.canvas.height)
    const ptById = new Map(save.points.map(p => [p.id, p]))
    ctx2d.lineJoin = 'round'
    ctx2d.lineCap = 'round'
    for (const l of save.lines) {
        const coords = l.pts.map(id => ptById.get(id)?.pos).filter((p): p is [number, number] => !!p)
        if (coords.length < 2)
            continue
        ctx2d.strokeStyle = l.color
        ctx2d.lineWidth = (l.width ?? 4) * scale
        ctx2d.beginPath()
        ctx2d.moveTo(coords[0][0] * scale, coords[0][1] * scale + titleH)
        for (let i = 1; i < coords.length; i++)
            ctx2d.lineTo(coords[i][0] * scale, coords[i][1] * scale + titleH)
        ctx2d.stroke()
    }
    const drawSta = (p: Save['points'][number], ring: string | undefined) => {
        const x = p.pos[0] * scale
        const y = p.pos[1] * scale + titleH
        if (ring) {
            ctx2d.strokeStyle = ring
            ctx2d.lineWidth = 2
            ctx2d.beginPath()
            ctx2d.arc(x, y, 10 * scale + 4, 0, Math.PI * 2)
            ctx2d.stroke()
        }
        ctx2d.fillStyle = '#ffffff'
        ctx2d.beginPath()
        ctx2d.arc(x, y, 4.5 * scale, 0, Math.PI * 2)
        ctx2d.fill()
        if (p.name) {
            ctx2d.font = `${Math.max(10, 11 * scale)}px sans-serif`
            ctx2d.fillStyle = '#333333'
            ctx2d.textAlign = 'center'
            ctx2d.fillText(p.name, x, y - 8 * scale)
            ctx2d.textAlign = 'start'
        }
    }
    const isActive = phase === 'active'
    const activeId = isActive && save.points[0] ? save.points[0].id : undefined
    const selId = isActive && save.points[1] ? save.points[1].id : undefined
    for (const p of save.points) {
        if (p.sta !== 1)
            continue
        drawSta(p, p.id === activeId ? '#e02020' : p.id === selId ? '#e08020' : undefined)
    }
}

/** 落盘 emitFile/返回 files 的全部文件（文本直写、图片 dataURL 解码） */
async function writeEmittedFiles(report: LabToolReport, outDir: string): Promise<void> {
    if (report.emittedFiles.length === 0)
        return
    fs.mkdirSync(outDir, { recursive: true })
    const { Canvas, Image } = await import('@napi-rs/canvas')
    for (const f of report.emittedFiles) {
        const safe = f.name.replace(/[\\/]/g, '_')
        if (f.type === 'text') {
            fs.writeFileSync(path.join(outDir, safe), f.payload.content ?? '', 'utf8')
        } else if (f.payload.dataUrl) {
            const img = new Image()
            img.src = f.payload.dataUrl
            const canvas = new Canvas(img.width, img.height)
            canvas.getContext('2d').drawImage(img, 0, 0)
            fs.writeFileSync(path.join(outDir, safe), await canvas.encode('png'))
        }
    }
}

/**
 * 出图模式驱动：真实画布跑一遍四项行为验证，主/active 各产一张整幅 PNG，
 * 文件落盘。返回的 report 与纯校验模式同口径（断言共用）。
 */
export async function runCustomToolLabWithPng(code: string, save: Save,
    pngDir: string, safeName: string): Promise<LabToolReport> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const titleH = 24
    const scale = Math.min(1.5, 1600 / save.cvsSize[0], 1200 / save.cvsSize[1])
    const w = Math.max(1, Math.round(save.cvsSize[0] * scale))
    const h = Math.max(1, Math.round(save.cvsSize[1] * scale))
    const holder: { list: PhaseCanvas[] } = { list: [] }
    const makeCtx: LabToolCtxFactory = (phase: LabToolPhase) => {
        const canvas = new Canvas(w, h + titleH)
        const ctx2d = canvas.getContext('2d')
        //先底衬后标题（底衬整幅铺背景色，会盖住先画的标题）
        drawUnderlay(ctx2d, save, scale, titleH, phase)
        ctx2d.fillStyle = '#333333'
        ctx2d.font = '14px sans-serif'
        ctx2d.fillText(`${safeName} @${phase === 'main' ? 'mainCvs' : 'activeOverlay'}`, 6, 17)
        holder.list.push({ phase, canvas })
        return new CvsContext(new CvsBlock(scale, 0, -titleH, ctx2d as unknown as CanvasRenderingContext2D))
    }
    const report = await runCustomToolLab(code, save, makeCtx)
    //每阶段最后一次取的画布即"录制到达后的命中回放"帧
    fs.mkdirSync(pngDir, { recursive: true })
    const lastOf = (phase: LabToolPhase) => [...holder.list].reverse().find(c => c.phase === phase)
    const main = report.main.declared ? lastOf('main') : undefined
    if (main)
        fs.writeFileSync(path.join(pngDir, `${safeName}@main.png`), await main.canvas.encode('png'))
    const active = report.active.declared ? lastOf('active') : undefined
    if (active)
        fs.writeFileSync(path.join(pngDir, `${safeName}@active.png`), await active.canvas.encode('png'))
    await writeEmittedFiles(report, path.join(pngDir, `files-${safeName}`))
    return report
}
