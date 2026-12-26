// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 颜色库（ColorSet）资源的数据模型与解析/序列化。
 *
 * 一个 ColorSet 资源（UserFileType.ColorSet）是一个 JSON 文件，内容为数组：
 *   [{ name: string, pri: number, content: string }]
 * 消费方见 aarc-core 的 mergeColorSourceItems（dataSourceOps.ts），
 * 字段名固定为 content（pri 允许数字或数字字符串）。
 *
 * 每个条目的 content 是多行文本：
 *   第 1 行：关键词，用 / 分隔（颜色面板侧边栏按此搜索）
 *   其余行：线路名:颜色（颜色可为空；线路名可带 * 前缀表示非官方/规划线，
 *          可带 (副名) 括号注释）
 */

import type { Save } from 'aarc-core/models/save'

export interface ColorLine {
    /** 冒号前的原始文本（线路名，可含 * 与 (副名)） */
    text: string
    /** 冒号后的颜色；undefined 表示该行没有冒号，原样保留 */
    color?: string
}

export interface ColorSetEntry {
    /** 颜色集名称（颜色面板中显示的组名） */
    name: string
    /** 优先级；>= 500 视为虚构/架空（isFictional） */
    pri: number
    /** content 的第一行：关键词，用 / 分隔 */
    keywordsLine: string
    /** content 的其余行 */
    lines: ColorLine[]
}

export interface ColorSetFileItem {
    name: string
    pri: number
    content: string
}

/** 从存档 JSON 文本构建一个新的颜色集条目（读取 save.lines 的线路名与颜色） */
export function buildEntryFromSaveFile(text: string, fileName: string): ColorSetEntry {
    let data: unknown
    try {
        data = JSON.parse(text)
    } catch {
        throw new Error('文件不是合法的 JSON')
    }
    const save = data as Partial<Save>
    if (!save || typeof save !== 'object' || !Array.isArray(save.lines))
        throw new Error('文件不是有效的存档（缺少 lines 数组）')
    const baseName = fileName.replace(/\.(aarc|save)\.json$/i, '').replace(/\.json$/i, '').trim() || '从存档导入'
    const lines: ColorLine[] = []
    const seen = new Set<string>()
    for (const l of save.lines) {
        // isFake（辅助线）与 parent 非空（支线）的线路不导入
        if (!l || typeof l !== 'object' || l.isFake || l.parent)
            continue
        // 无名线路（导出时未命名）以 id 兜底，保证颜色仍能导入
        const name = typeof l.name === 'string' && l.name.trim()
            ? l.name.trim()
            : `线路${typeof l.id === 'number' ? l.id : lines.length + 1}`
        const color = typeof l.color === 'string' ? l.color.trim() : ''
        const key = `${name}:${color}`
        if (seen.has(key))
            continue
        seen.add(key)
        lines.push({ text: name, color })
    }
    if (lines.length === 0)
        throw new Error('存档中没有可导入的线路')
    return { name: baseName, pri: 0, keywordsLine: baseName, lines }
}

/** 数据源对颜色集文件的限制（aarc-core dataSourceOps.ts），保存前据此校验 */
export const maxColorSetFileItems = 512
export const maxColorSetFileBytes = 128 * 1024

export function emptyEntry(): ColorSetEntry {
    return { name: '', pri: 0, keywordsLine: '', lines: [] }
}

/**
 * 生成颜色库缩略图：取前 25 个去重有效颜色，排成 5x5 色块矩阵，
 * 外侧留 10% padding，色块之间留 5% 空隙；输出 webp。
 * 浏览器端 canvas 生成（与 ImageUpload.vue 的前端缩略图先例一致）；失败/无颜色时返回 undefined
 */
export async function buildColorSetThumbBlob(entries: ColorSetEntry[]): Promise<Blob | undefined> {
    const colors: string[] = []
    outer: for (const e of entries) {
        for (const l of e.lines) {
            const c = (l.color ?? '').trim()
            if (c && CSS.supports('color', c) && !colors.includes(c)) {
                colors.push(c)
                if (colors.length >= 25)
                    break outer
            }
        }
    }
    if (colors.length === 0)
        return undefined
    const size = 250
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx)
        return undefined
    const pad = size * 0.1
    const gap = size * 0.05
    const cell = size * 0.12
    for (let i = 0; i < 25; i++) {
        const col = i % 5, row = Math.floor(i / 5)
        ctx.fillStyle = colors[i] ?? '#f0f0f0'
        ctx.fillRect(pad + col * (cell + gap), pad + row * (cell + gap), cell, cell)
    }
    return await new Promise<Blob | undefined>(resolve =>
        canvas.toBlob(b => resolve(b ?? undefined), 'image/webp', 0.8))
}

/** 颜色集是否完全空白（无任何有效内容） */
export function isEntryEmpty(e: ColorSetEntry): boolean {
    return !e.name.trim() && !e.keywordsLine.trim()
        && !e.lines.some(l => l.text.trim() || (l.color ?? '').trim())
}

export function parseEntryContent(content: string): { keywordsLine: string; lines: ColorLine[] } {
    const rows = content.split('\n').filter(x => !!x.trim())
    const keywordsLine = rows.shift()?.trim() ?? ''
    const lines: ColorLine[] = rows.map(row => {
        const rowT = row.trim()
        const colon = rowT.indexOf(':')
        if (colon === -1)
            return { text: rowT }
        return { text: rowT.slice(0, colon).trim(), color: rowT.slice(colon + 1).trim() }
    })
    return { keywordsLine, lines }
}

export function serializeEntry(entry: ColorSetEntry): string {
    const rows = [
        entry.keywordsLine.trim(),
        ...entry.lines.map(l => l.color === undefined ? l.text : `${l.text}:${l.color}`),
    ]
    return rows.filter(x => !!x.trim()).join('\n')
}

/** 解析资源 JSON 文本；格式不合法时抛出带说明的 Error */
export function parseColorSetFile(text: string): ColorSetFileItem[] {
    let data: unknown
    try {
        data = JSON.parse(text)
    } catch {
        throw new Error('文件不是合法的 JSON')
    }
    if (!Array.isArray(data))
        throw new Error('文件内容应为数组')
    return data.map((item, idx) => {
        if (!item || typeof item !== 'object')
            throw new Error(`第 ${idx + 1} 个条目不是对象`)
        const raw = item as Record<string, unknown>
        if (typeof raw.name !== 'string' || !raw.name.trim())
            throw new Error(`第 ${idx + 1} 个条目缺少名称(name)`)
        const pri = typeof raw.pri === 'number' ? raw.pri
            : typeof raw.pri === 'string' ? parseInt(raw.pri, 10) : NaN
        if (isNaN(pri))
            throw new Error(`第 ${idx + 1} 个条目的优先级(pri)不是数字`)
        const content = typeof raw.content === 'string' ? raw.content
            : typeof raw.data === 'string' ? raw.data : undefined
        if (content === undefined)
            throw new Error(`第 ${idx + 1} 个条目缺少内容(content)`)
        return { name: raw.name.trim(), pri, content }
    })
}

export function stringifyColorSetFile(entries: ColorSetEntry[]): string {
    const items: ColorSetFileItem[] = entries.map(e => ({
        name: e.name.trim(),
        pri: e.pri,
        content: serializeEntry(e),
    }))
    return JSON.stringify(items, null, 1)
}

/** 把任意 CSS 颜色文本规范化成 #rrggbb（供取色器回显）；无法识别时返回 undefined */
export function colorToHex(color: string): string | undefined {
    const c = color.trim()
    if (!c)
        return undefined
    if (/^#[0-9a-fA-F]{6}$/.test(c))
        return c.toLowerCase()
    if (/^#[0-9a-fA-F]{3}$/.test(c))
        return '#' + [...c.slice(1)].map(x => x + x).join('').toLowerCase()
    const m = c.toLowerCase().match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/)
    if (m)
        return '#' + m.slice(1).map(x => Number(x).toString(16).padStart(2, '0')).join('')
    return undefined
}
