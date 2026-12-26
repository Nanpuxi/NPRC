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
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { RecCanvasExecutor, replayRecInstructions } from 'aarc-core/models/cvs/recordCanvas/adapters'
import { isRecDeferRecording, isRecNoneRecording, RecInstruction } from 'aarc-core/models/cvs/recordCanvas/types'
import { defaultTagStyle } from 'aarc-core/models/cvs/tagStyle/defaultTagStyle'
import { createTagPaintResolver, resolveTagPaint } from 'aarc-core/models/cvs/tagStyle/paintResolver'
import { recordTagStyleAvatar, replayTagStyleAvatar, tagStyleAvatarSize } from 'aarc-core/models/cvs/tagStyle/avatar'
import {
    drawTagSampleFallback, resolveTagStyleSamplePaintFor, runWithTagStyleSampleStores,
    tagStyleSamplePalette, tagStyleSampleScenarios
} from 'aarc-core/models/cvs/tagStyle/samples'
import { TagInfo, TagPaint, TagRenderFrameContext } from 'aarc-core/models/cvs/tagStyle/types'
import { LabSceneUnit, LabTagStyleReport, localSessionFactory } from './tagStyleLabDriver'
import { registerLabCjkFont } from './labCjkFont'

/**
 * 文字标签样式 lab 的 PNG 画廊渲染（批次 E，对标 labGalleryPng.ts）：
 * 把 lab 报告的全部场景画到一张网格图里，供 agent 读图自证 / 人类快速目检。
 * @napi-rs/canvas 为 lab 专用 devDependency，动态 import——仅在 TAGSTYLE_LAB_PNG
 * 开启时加载（models 层绝不引用，浏览器构建不受影响）。
 * 与 staStyle 的差异：defaultTagStyle 依赖 raw 逃生门无法离线录制，defer 单元
 * 在回放时用真实 ctx 当帧画 default（drawTagSampleFallback，临时 pinia 样例宿主
 * 环境）；none 画空。
 */

const cellW = 160
const cellH = 150
const labelH = 16
const cols = 5
/** 逻辑坐标 → 像素 */
const scale = 1.2

/** 单单元回放到 CvsContext：none → 空；defer → default 当帧兜底；内容 → 回放 */
function replayTagRec(rec: RecInstruction<TagPaint>[], info: TagInfo, cvs: CvsContext){
    if (isRecNoneRecording(rec))
        return
    if (isRecDeferRecording(rec)){
        drawTagSampleFallback(info, cvs)
        return
    }
    //按场景 forLine 解析颜色（含淡化快照），无 forLine 时回退固定色表
    replayRecInstructions(rec, cvs, resolveTagStyleSamplePaintFor(info))
}

interface Cell {
    title: string
    /** 逻辑中心（cell 居中用） */
    center: [number, number]
    rec?: RecInstruction<TagPaint>[]
    info?: TagInfo
    error?: string
}

function buildCells(report: LabTagStyleReport): Cell[] {
    //PNG 只画 normal 帧（exporting 帧视觉差异通常为零；其错误仍经 labReportErrors 断言）
    const normal = report.frames.find(f => f.frameName === 'normal')
    if (!normal)
        return []
    return normal.units.map((u, i) => {
        const info = tagStyleSampleScenarios[i].info
        return u.error
            ? { title: u.name, center: [info.tag.pos[0], info.tag.pos[1]], error: u.error }
            : { title: u.name, center: [info.tag.pos[0], info.tag.pos[1]], rec: u.value, info }
    })
}

/** 渲染 lab 报告为一张 PNG 画廊图并写入 outPath（自动建目录） */
export async function renderTagLabGalleryPng(report: LabTagStyleReport, outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const cells = buildCells(report)
    const rows = Math.ceil(cells.length / cols)
    const titleH = 24
    const canvas = new Canvas(cols * cellW, rows * cellH + titleH)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = tagStyleSamplePalette.bgColor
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
        } else if (cell.rec && cell.info) {
            const cx = ox + cellW / 2
            const cy = oy + labelH + (cellH - labelH) / 2
            const cvs = new CvsContext(new CvsBlock(scale,
                cell.center[0] * scale - cx, cell.center[1] * scale - cy,
                ctx as unknown as CanvasRenderingContext2D))
            replayTagRec(cell.rec, cell.info, cvs)
        }
        ctx.restore()
    })
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
}

// ===== 资源头像渲染（与浏览器上传缩略图同一场景/回放路径：tagStyle/avatar.ts）=====

/** 用本地会话录制头像场景并渲染正方形 PNG（gallery/<name>@avatar.png） */
export async function renderTagLabAvatarPng(code: string, outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const canvas = new Canvas(tagStyleAvatarSize, tagStyleAvatarSize)
    const { recs, frame } = await recordTagStyleAvatar(code, { sessionFactory: localSessionFactory })
    //回放 defer 兜底画 default 需要 pinia（default 样式读 config/rect store）：样例宿主环境
    runWithTagStyleSampleStores(() =>
        replayTagStyleAvatar(recs, frame, canvas.getContext('2d') as unknown as CanvasRenderingContext2D))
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

// ===== 实战存档整幅回放（tagStyleLab/preview.save.json）=====

/**
 * 实战存档整幅 PNG：只画文本标签层（真实坐标回放；线路/车站等其他层不画——
 * 本用途是关注标签局部效果，整帧效果用画廊页的实战模式目检）。
 * defer/单元错误按 default 兜底（调用方须保证当前 pinia 已装载该存档，
 * default 样式与 createTagPaintResolver 的线路解析依赖它）；none 画空；
 * 单元错误处叠加红色 ERR 标记。
 */
export async function renderTagLabScenePng(title: string,
    recs: LabSceneUnit<TagInfo, RecInstruction<TagPaint>[]>[],
    frame: TagRenderFrameContext, cvsSize: [number, number], outPath: string): Promise<void> {
    await registerLabCjkFont()
    const { Canvas } = await import('@napi-rs/canvas')
    const titleH = 24
    const scale = Math.min(1, 2048 / cvsSize[0], 2048 / cvsSize[1])
    const w = Math.max(1, Math.round(cvsSize[0] * scale))
    const h = Math.max(1, Math.round(cvsSize[1] * scale))
    const canvas = new Canvas(w, h + titleH)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = frame.palette.bgColor
    ctx.fillRect(0, 0, w, h + titleH)
    ctx.fillStyle = '#333333'
    ctx.font = '14px sans-serif'
    ctx.fillText(title, 6, 17)
    const cvs = new CvsContext(new CvsBlock(scale, 0, -titleH, ctx as unknown as CanvasRenderingContext2D))
    const resolver = createTagPaintResolver(frame.palette)

    for (const u of recs) {
        if (u.value && isRecNoneRecording(u.value))
            continue
        if (!u.value || isRecDeferRecording(u.value)) {
            //defer/单元错误：按宿主语义以 default 兜底当帧直画
            const executor = new RecCanvasExecutor(cvs, resolveTagPaint)
            defaultTagStyle.drawTag(u.info, executor, frame)
            continue
        }
        replayRecInstructions(u.value, cvs, resolver)
    }

    //单元错误标记：红点 + ERR（录制已按 defer→default 兜底，此处提示该单元脚本抛错/校验失败）
    for (const u of recs) {
        if (!u.error)
            continue
        const x = u.info.tag.pos[0] * scale
        const y = u.info.tag.pos[1] * scale + titleH
        ctx.fillStyle = '#cc0000'
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, 2 * Math.PI)
        ctx.fill()
        ctx.font = '11px sans-serif'
        ctx.fillText('ERR', x + 7, y + 4)
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
}
