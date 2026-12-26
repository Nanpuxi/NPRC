// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { runEditCase, runExtendCase, formatEditReport } from './perfLabEdit'
import { parseViewRect, parseFrame } from './perfLabDriver'

/**
 * 编辑场景性能 lab（真实拖动管线驱动，见 perfLabEdit.ts 头注）：
 * 对 PERF_LAB_DIR/saves/*.json 逐档跑"选中点拖动"全程（down→3×move+active画布
 * →up 主渲染+undo push），输出各段耗时。未设置 PERF_LAB_DIR 时整个 describe 跳过。
 *
 * 环境变量（与 lab:perf 同系）：
 * - PERF_LAB_EDIT_DRAGS / PERF_LAB_EDIT_WARMUP：计时/预热拖动次数（默认 5/1）
 * - PERF_LAB_VIEWPORT / PERF_LAB_FRAME：同 lab:perf（视口缩小时选视口中心的点）
 * - PERF_LAB_DPR：画布像素额外倍率，模拟高分屏（默认 1）
 *
 * 用法：pnpm --filter aarc-core lab:perf:edit
 */

const labDir = process.env.PERF_LAB_DIR
    ? path.resolve(process.env.PERF_LAB_DIR)
    : undefined
const savesDir = labDir ? path.join(labDir, 'saves') : undefined
const drags = Math.max(1, parseInt(process.env.PERF_LAB_EDIT_DRAGS ?? '5', 10) || 5)
const warmup = Math.max(0, parseInt(process.env.PERF_LAB_EDIT_WARMUP ?? '1', 10) || 1)
const viewRect = parseViewRect(process.env.PERF_LAB_VIEWPORT)
const frame = parseFrame(process.env.PERF_LAB_FRAME)
const dpr = Math.max(0.5, parseFloat(process.env.PERF_LAB_DPR ?? '1') || 1)

interface LabSaveEntry {
    file: string
    name: string
    loadError?: string
}

function loadSaves(): LabSaveEntry[] {
    if (!savesDir)
        return []
    let files: string[]
    try {
        files = fs.readdirSync(savesDir)
    } catch (e) {
        return [{ file: savesDir, name: savesDir,
            loadError: `存档目录不可读：${e instanceof Error ? e.message : String(e)}` }]
    }
    const entries = files
        .filter(f => f.endsWith('.json'))
        .sort()
        .map(f => ({ file: f, name: f.replace(/\.json$/, '') }))
    return entries.length > 0 ? entries : [{ file: savesDir, name: savesDir,
        loadError: 'saves/ 目录内没有 .json 存档文件' }]
}
const saveEntries = loadSaves()

describe.skipIf(!labDir)('编辑场景性能 lab（真实拖动管线，PERF_LAB_DIR 驱动）', () => {
    for (const entry of saveEntries) {
        it(`存档「${entry.name}」拖动编辑耗时剖析`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            if (process.env.PERF_LAB_VIEWPORT && !viewRect)
                throw new Error(`PERF_LAB_VIEWPORT 格式非法：${process.env.PERF_LAB_VIEWPORT}`)
            if (process.env.PERF_LAB_FRAME && !frame)
                throw new Error(`PERF_LAB_FRAME 格式非法：${process.env.PERF_LAB_FRAME}`)
            const report = await runEditCase({
                savePath: path.join(savesDir!, entry.file),
                name: entry.name,
                drags, warmup,
                view: viewRect,
                frame,
                dpr,
            })
            process.stdout.write(formatEditReport(report))
            expect(report.error).toBeUndefined()
            //拖动应真实发生（up 触发的主渲染帧记录存在）
            expect(report.renderSteps.length).toBeGreaterThanOrEqual(warmup + drags)
        }, 10 * 60 * 1000)
        it(`存档「${entry.name}」延长线路耗时剖析`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            if (process.env.PERF_LAB_VIEWPORT && !viewRect)
                throw new Error(`PERF_LAB_VIEWPORT 格式非法：${process.env.PERF_LAB_VIEWPORT}`)
            if (process.env.PERF_LAB_FRAME && !frame)
                throw new Error(`PERF_LAB_FRAME 格式非法：${process.env.PERF_LAB_FRAME}`)
            const report = await runExtendCase({
                savePath: path.join(savesDir!, entry.file),
                name: entry.name,
                drags, warmup,
                view: viewRect,
                frame,
                dpr,
            })
            process.stdout.write(formatEditReport(report))
            expect(report.error).toBeUndefined()
            expect(report.renderSteps.length).toBeGreaterThanOrEqual(warmup + drags)
        }, 10 * 60 * 1000)
    }
})
