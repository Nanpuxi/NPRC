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
import { labToolErrors, runCustomToolLab } from './customToolLabDriver'
import { runCustomToolLabWithPng } from './customToolLabPng'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { Save } from 'aarc-core/models/save'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { resetIdCounter, createEmptySave, createPoint, createLine } from '../helpers/saveFactory'

/**
 * 自定义工具 lab（docs/diy-custom-tool/README.md）：
 * 对 CUSTOMTOOL_LAB_DIR 指向的工具目录（tools/*.json，上传格式 JSON 包装
 * [{ name, code, ...元数据 }] 或裸 { code }）逐工具跑四项行为的 headless 验证——
 * 主画布锚点回放 / activeOverlay 实时通路 / 文件产出 / saveOps 真实应用+diff，
 * 真实 prelude/epilogue + 真实校验器 + 真实 runAction 通路（customToolLabDriver）。
 * 未设置 CUSTOMTOOL_LAB_DIR 时整个 describe 跳过（不进常规测试运行）。
 * 设置 CUSTOMTOOL_LAB_PNG=1 时改用真实画布驱动并出画廊 PNG
 * （<labDir>/gallery/<name>@main|@active.png 与 files-<name>/）。
 * 用法（package script）：pnpm --filter aarc-core lab:custom-tool（:png 出图）
 *
 * 原子样例存档（全部工具共享的构造器，每工具一份全新副本）：两线四点一标签，
 * 覆盖 points/lines/textTags/cvsSize 切片与选中态注入。
 * 实战存档渲染：<labDir>/preview.save.json 存在时追加同口径用例（勿过大）。
 */

interface LabToolEntry {
    file: string
    name: string
    code: string
    /** 条目加载失败信息（JSON 损坏/缺 tools 目录等）；存在时各用例直接失败 */
    loadError?: string
}

const labDir = process.env.CUSTOMTOOL_LAB_DIR
    ? path.resolve(process.env.CUSTOMTOOL_LAB_DIR)
    : undefined
const pngDir = labDir && process.env.CUSTOMTOOL_LAB_PNG
    ? path.join(labDir, 'gallery')
    : undefined
const previewSavePath = labDir ? path.join(labDir, 'preview.save.json') : undefined
const hasPreviewSave = !!previewSavePath && fs.existsSync(previewSavePath)

function loadTools(): LabToolEntry[] {
    if (!labDir)
        return []
    const toolsDir = path.join(labDir, 'tools')
    let files: string[]
    try {
        files = fs.readdirSync(toolsDir)
    } catch (e) {
        return [{ file: toolsDir, name: toolsDir, code: '',
            loadError: `工具目录不可读：${e instanceof Error ? e.message : String(e)}` }]
    }
    return files
        .filter(f => f.endsWith('.json'))
        .sort()
        .map(f => {
            const fallbackName = f.replace(/\.json$/, '')
            try {
                const text = fs.readFileSync(path.join(toolsDir, f), 'utf8')
                //与 customToolStore.unpackToolCode 同口径的宽容解析：
                //数组取首元素 code / 对象取 code / 非 JSON 视为脚本原文
                let code: unknown
                const trimmed = text.trim()
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    const parsed: unknown = JSON.parse(trimmed)
                    code = Array.isArray(parsed)
                        ? (parsed[0] as Record<string, unknown> | undefined)?.code
                        : (parsed as Record<string, unknown>).code
                } else {
                    code = text
                }
                if (typeof code !== 'string' || !code.trim())
                    throw new Error('工具文件缺少 code 字段（应为 [{ name, code }] JSON 包装或裸脚本）')
                return {
                    file: f,
                    name: fallbackName,
                    code
                }
            } catch (e) {
                //单文件损坏不拖垮整个 lab：转为独立失败用例，其余工具照常跑
                return { file: f, name: fallbackName, code: '',
                    loadError: `工具文件加载失败：${e instanceof Error ? e.message : String(e)}` }
            }
        })
}
const toolEntries = loadTools()

/** 原子样例存档：两线（1号线 甲-乙-丙 / 2号线 乙-丁）四点一标签（每工具取全新副本） */
function buildAtomicSave(): Save {
    resetIdCounter()
    const mk = (id: number, name: string, x: number, y: number, sta = 1) => {
        const p = createPoint(id, name)
        p.pos = [x, y]
        p.sta = sta as typeof p.sta
        return p
    }
    return createEmptySave({
        points: [
            mk(1, '甲站', 120, 120),
            mk(2, '乙站', 300, 120),
            mk(3, '丙站', 300, 280),
            mk(4, '', 480, 280, 0),
        ],
        lines: [
            createLine([1, 2, 3], { name: '1号线', nameSub: 'Line 1', color: '#e60012', width: 5 }),
            createLine([2, 4], { name: '2号线', nameSub: 'Line 2', color: '#009944', width: 4 }),
        ],
        textTags: [{ id: 90, pos: [200, 400], text: '示例标签', textS: 'Sample Tag' }],
        cvsSize: [640, 480],
        meta: { textTagIconsVersion: 1 },
    })
}

/** 吸收式 ctx stub：冒充 CvsContext（计数由 driver 的 countingCtx 代理负责） */
function makeAbsorbCtx(): CvsContext {
    return new Proxy({}, {
        get: (_t, p) => p === Symbol.toPrimitive ? undefined : () => undefined,
        set: () => true,
    }) as unknown as CvsContext
}

async function runEntry(entry: LabToolEntry, save: Save) {
    const safe = entry.name.replace(/[\\/]/g, '_')
    if (pngDir)
        return runCustomToolLabWithPng(entry.code, save, pngDir, safe)
    return runCustomToolLab(entry.code, save, () => makeAbsorbCtx())
}

function labLog(entry: LabToolEntry, r: Awaited<ReturnType<typeof runCustomToolLab>>) {
    const caps: string[] = []
    if (r.main.declared)
        caps.push(`主画布(${r.layer}) ${r.main.calls} 调用`)
    if (r.active.declared)
        caps.push(`active ${r.active.calls} 调用`)
    if (r.actions.length)
        caps.push(`actions[${r.actions.map(a => a.error ? `${a.name}:ERR` : `${a.name}:应用${a.applied ?? '-'}/变${a.changedElts ?? '-'}/件${a.files ?? 0}`).join(', ')}]`)
    if (r.emittedFiles.length)
        caps.push(`文件 ${r.emittedFiles.map(f => f.name).join(', ')}`)
    if (r.viewOps.selects || r.viewOps.focusViews)
        caps.push(`视图 select×${r.viewOps.selects} focus×${r.viewOps.focusViews}`)
    console.log(`[lab] ${entry.name}（${r.displayName}#${r.id}）：${caps.join('；') || '无可验证能力'}`)
}

describe.skipIf(!labDir)('自定义工具 lab 原子样例存档（内置两线四点一标签）', () => {
    for (const entry of toolEntries) {
        it(`工具「${entry.name}」通过四项行为 headless 验证`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const report = await runEntry(entry, buildAtomicSave())
            labLog(entry, report)
            expect(labToolErrors(report)).toEqual([])
        })
    }
})

describe.skipIf(!labDir || !hasPreviewSave)('自定义工具 lab 实战存档（preview.save.json）', () => {
    for (const entry of toolEntries) {
        it(`工具「${entry.name}」实战存档四项行为验证`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const save = normalizeSave(JSON.parse(fs.readFileSync(previewSavePath!, 'utf8')))
            const report = await runEntry(entry, save)
            labLog(entry, report)
            expect(labToolErrors(report)).toEqual([])
        })
    }
})
