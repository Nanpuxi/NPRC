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
import { runPerfCase, formatPerfReport, parseViewRect, parseFrame } from './perfLabDriver'

/**
 * 性能分析 lab（headless 渲染耗时剖析）：
 * 对 PERF_LAB_DIR 指向的目录内 saves/*.json（每个文件一个完整存档）逐档跑
 * mainCvsDispatcher 整帧渲染，命令行输出各渲染步骤的 冷首帧/avg/min/max。
 * 未设置 PERF_LAB_DIR 时整个 describe 跳过（不进常规测试运行）。
 *
 * 环境变量（各场景的组合与口径见 perfLab/README.md）：
 * - PERF_LAB_RUNS / PERF_LAB_WARMUP：计时/预热次数（默认 5/2）
 * - PERF_LAB_VIEWPORT："left,top,right,bottom"（0..1 占全图比例），模拟放大到该视口；
 *   不设置 = 全量。线路省略/集群剔除按此真实生效
 * - PERF_LAB_MUTATE=1：每次计时运行前 bust 缓存（编辑后整帧重渲染口径）
 * - PERF_LAB_FRAME："1600x900"（默认），模拟的编辑器可视窗口 CSS 尺寸
 * - PERF_LAB_PNG=1：每个存档额外把末帧落到 <labDir>/gallery/<name>.png，
 *   自证渲染没有跑偏（口径与测速一致，含视口）
 *
 * 用法（package script）：pnpm --filter aarc-core lab:perf
 * 输出走 process.stdout（vitest silent:'passed-only' 会吞掉通过用例的 console.log）。
 */

const labDir = process.env.PERF_LAB_DIR
    ? path.resolve(process.env.PERF_LAB_DIR)
    : undefined
const savesDir = labDir ? path.join(labDir, 'saves') : undefined
const pngDir = labDir && process.env.PERF_LAB_PNG
    ? path.join(labDir, 'gallery')
    : undefined
const runs = Math.max(1, parseInt(process.env.PERF_LAB_RUNS ?? '5', 10) || 5)
const warmup = Math.max(0, parseInt(process.env.PERF_LAB_WARMUP ?? '2', 10) || 2)
const viewRect = parseViewRect(process.env.PERF_LAB_VIEWPORT)
const frame = parseFrame(process.env.PERF_LAB_FRAME)
const mutate = process.env.PERF_LAB_MUTATE === '1'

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

describe.skipIf(!labDir)('性能分析 lab（PERF_LAB_DIR 驱动）', () => {
    for (const entry of saveEntries) {
        it(`存档「${entry.name}」整帧渲染耗时剖析`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            if (process.env.PERF_LAB_VIEWPORT && !viewRect)
                throw new Error(`PERF_LAB_VIEWPORT 格式非法：${process.env.PERF_LAB_VIEWPORT}（应为 left,top,right,bottom，0..1）`)
            if (process.env.PERF_LAB_FRAME && !frame)
                throw new Error(`PERF_LAB_FRAME 格式非法：${process.env.PERF_LAB_FRAME}（应为 宽x高，如 1600x900）`)
            const report = await runPerfCase({
                savePath: path.join(savesDir!, entry.file),
                name: entry.name,
                runs, warmup,
                view: viewRect,
                frame,
                mutate,
            })
            process.stdout.write(formatPerfReport(report))
            if (pngDir && !report.error) {
                //末帧落盘自证：与测速同口径（含视口）重渲染一次取画布
                const { renderLastFramePng } = await import('./perfLabPng')
                await renderLastFramePng(path.join(savesDir!, entry.file),
                    path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}.png`),
                    { view: viewRect, frame })
            }
            expect(report.error).toBeUndefined()
            expect(report.totalMs.length).toBe(runs)
            expect(report.steps.length).toBeGreaterThan(0)
        }, 10 * 60 * 1000)
    }
})
