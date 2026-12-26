// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 自定义工具的操作 UI 声明（docs/diy-custom-tool/README.md §5.1）。
 * 机制层落在 recordCanvas（领域无关），供 customTool 宿主使用：
 * 脚本在 register('customTool', {...}) 的 ui 数组中声明三类控件——
 * 'param'（复用 StyleParamDecl 五型标量 schema）、'action'（按钮）、
 * 'list'（结构化列表：创作者声明元素字段与长度上下限，使用者增删/移动元素）。
 * 声明即文档：宿主据此生成表单，脚本不写任何 UI 代码。
 */

import {
    StyleParamDecl, StyleParamValue, StyleParamValues,
    STYLE_PARAM_STRING_MAX,
    validateStyleParamDeclOne
} from "./params"

/** param 控件项：kind 判别 + StyleParamDecl 全文（scope/clusterUnique 为样式语义，工具侧忽略并剔除） */
export type ToolUiParamDecl = { kind: 'param' } & StyleParamDecl

/** 按钮项：name 为 action 标识（onAction 首参），confirm 为可选的点击确认文案 */
export interface ToolUiActionDecl {
    kind: 'action'
    name: string
    label?: string
    confirm?: string
}

/** 结构化列表项：fields 只允许标量五型（v1 不允许嵌套 list） */
export interface ToolUiListDecl {
    kind: 'list'
    name: string
    label?: string
    description?: string
    /** 长度下限（缺省 0）；初始值 = min 个默认元素 */
    min?: number
    /** 长度上限（缺省 64，硬上限 TOOL_UI_LIST_MAX） */
    max?: number
    /** 元素摘要标题取自该字段值（可选，缺省显示序号） */
    titleField?: string
    fields: StyleParamDecl[]
}

export type ToolUiDecl = ToolUiParamDecl | ToolUiActionDecl | ToolUiListDecl

/** 列表值：元素为字段名 → 标量 */
export type ToolListValue = StyleParamValues[]
/** 工具 UI 值全集：param 标量 + list 数组 */
export type ToolValues = Record<string, StyleParamValue | ToolListValue>

/** ui 声明条数上限 */
export const TOOL_UI_DECL_LIMIT = 64
/** 列表长度硬上限（防失控脚本撑爆 UI/克隆） */
export const TOOL_UI_LIST_MAX = 64
/** 列表字段数上限 */
export const TOOL_UI_LIST_FIELDS_MAX = 32
/** values 总 JSON 上限 */
export const TOOL_VALUES_JSON_MAX = 64 * 1024
const LABEL_LIMIT = 200
const CONFIRM_LIMIT = 500

const NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v)
}

/**
 * 校验工具的 ui 声明（握手时调用，声明来自不可信脚本）。
 * 逐项降级：合法项入 decls，非法项入 errors 并丢弃（调用方负责 warn），
 * 与 styleParams 的 validateStyleParamDecls 同哲学。name 在 ui 数组内唯一。
 */
export function validateToolUiDecls(raw: unknown): { decls: ToolUiDecl[], errors: string[] } {
    if (raw === undefined || raw === null)
        return { decls: [], errors: [] }
    if (!Array.isArray(raw))
        return { decls: [], errors: ['ui 必须是数组'] }
    if (raw.length > TOOL_UI_DECL_LIMIT)
        return { decls: [], errors: [`ui 条目过多（${raw.length}），上限 ${TOOL_UI_DECL_LIMIT}`] }
    const decls: ToolUiDecl[] = []
    const errors: string[] = []
    const names = new Set<string>()
    for (const [i, item] of raw.entries()) {
        const at = `ui 第 ${i + 1} 项`
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            errors.push(`${at}：必须是对象`)
            continue
        }
        const d = item as Record<string, unknown>
        if (typeof d.name !== 'string' || !NAME_PATTERN.test(d.name)) {
            errors.push(`${at}：name 必须是字母开头的标识符`)
            continue
        }
        if (names.has(d.name)) {
            errors.push(`${at}（${d.name}）：name 在 ui 数组内重复`)
            continue
        }
        if (d.label !== undefined && (typeof d.label !== 'string' || d.label.length > LABEL_LIMIT)) {
            errors.push(`${at}（${d.name}）：label 必须是 ≤${LABEL_LIMIT} 字符的字符串`)
            continue
        }
        if (d.description !== undefined && (typeof d.description !== 'string' || d.description.length > 2000)) {
            errors.push(`${at}（${d.name}）：description 超长`)
            continue
        }
        if (d.kind === 'param') {
            const { decl, error } = validateStyleParamDeclOne(item, i)
            if (error || !decl) {
                errors.push(`${at}（${d.name}）：${error ?? '声明非法'}`)
                continue
            }
            const { scope, clusterUnique, ...rest } = decl as StyleParamDecl & { scope?: unknown, clusterUnique?: unknown }
            void scope; void clusterUnique
            names.add(d.name)
            decls.push({ kind: 'param', ...rest } as ToolUiParamDecl)
            continue
        }
        if (d.kind === 'action') {
            if (d.confirm !== undefined && (typeof d.confirm !== 'string' || d.confirm.length > CONFIRM_LIMIT)) {
                errors.push(`${at}（${d.name}）：confirm 必须是 ≤${CONFIRM_LIMIT} 字符的字符串`)
                continue
            }
            names.add(d.name)
            decls.push({ kind: 'action', name: d.name, label: d.label as string | undefined, confirm: d.confirm as string | undefined })
            continue
        }
        if (d.kind === 'list') {
            const min = d.min === undefined ? 0 : d.min
            const max = d.max === undefined ? TOOL_UI_LIST_MAX : d.max
            if (!isFiniteNumber(min) || !Number.isInteger(min) || min < 0 || min > TOOL_UI_LIST_MAX) {
                errors.push(`${at}（${d.name}）：min 必须是 0~${TOOL_UI_LIST_MAX} 的整数`)
                continue
            }
            if (!isFiniteNumber(max) || !Number.isInteger(max) || max < 1 || max > TOOL_UI_LIST_MAX) {
                errors.push(`${at}（${d.name}）：max 必须是 1~${TOOL_UI_LIST_MAX} 的整数`)
                continue
            }
            if (min > max) {
                errors.push(`${at}（${d.name}）：min 不能大于 max`)
                continue
            }
            if (!Array.isArray(d.fields) || d.fields.length === 0 || d.fields.length > TOOL_UI_LIST_FIELDS_MAX) {
                errors.push(`${at}（${d.name}）：fields 必须是 1~${TOOL_UI_LIST_FIELDS_MAX} 项的数组`)
                continue
            }
            // 字段复用 styleParams 单项校验（含字段名元素内唯一），逐项降级丢弃；
            // scope/clusterUnique 为样式语义，剔除
            const fields: StyleParamDecl[] = []
            for (const [fi, f] of d.fields.entries()) {
                const r = validateStyleParamDeclOne(f, fi)
                if (r.error || !r.decl)
                    continue
                const { scope, clusterUnique, ...rest } = r.decl as StyleParamDecl & { scope?: unknown, clusterUnique?: unknown }
                void scope; void clusterUnique
                fields.push(rest as StyleParamDecl)
            }
            if (fields.length === 0) {
                errors.push(`${at}（${d.name}）：fields 无有效项`)
                continue
            }
            if (d.titleField !== undefined
                && (typeof d.titleField !== 'string' || !fields.some(f => f.name === d.titleField))) {
                errors.push(`${at}（${d.name}）：titleField 必须是 fields 中的字段名`)
                continue
            }
            names.add(d.name)
            decls.push({
                kind: 'list', name: d.name,
                label: d.label as string | undefined,
                description: d.description as string | undefined,
                min, max,
                titleField: d.titleField as string | undefined,
                fields
            })
            continue
        }
        errors.push(`${at}（${d.name}）：kind 必须是 'param'|'action'|'list'`)
    }
    return { decls, errors }
}

/** 单值归一：类型/枚举/边界合法则返回值（number 越界钳制、string 超长截断），非法返回 undefined（调用方回落 default） */
function normalizeScalar(decl: StyleParamDecl, v: unknown): StyleParamValue | undefined {
    switch (decl.type) {
        case 'number': {
            if (!isFiniteNumber(v))
                return undefined
            let n = v
            if (decl.min !== undefined && n < decl.min) n = decl.min
            if (decl.max !== undefined && n > decl.max) n = decl.max
            return n
        }
        case 'boolean':
            return typeof v === 'boolean' ? v : undefined
        case 'color':
            return typeof v === 'string' ? v : undefined
        case 'enum':
            return typeof v === 'string' && decl.options.some(o => o.value === v) ? v : undefined
        case 'string': {
            if (typeof v !== 'string')
                return undefined
            const limit = decl.maxLength ?? STYLE_PARAM_STRING_MAX
            return v.length > limit ? v.slice(0, limit) : v
        }
    }
}

function defaultElement(decls: StyleParamDecl[]): StyleParamValues {
    const el: StyleParamValues = {}
    for (const f of decls)
        el[f.name] = f.default
    return el
}

function normalizeListElement(fields: StyleParamDecl[], raw: unknown): StyleParamValues {
    const el = defaultElement(fields)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return el
    const r = raw as Record<string, unknown>
    for (const f of fields) {
        const n = normalizeScalar(f, r[f.name])
        if (n !== undefined)
            el[f.name] = n
    }
    return el
}

/**
 * 值归一化（工具加载与 ui 动态替换后调用）：按声明重建 values——
 * 丢弃未知键；param 标量类型不符回落 default；list 截断/补默认至 [min,max]，
 * 元素字段逐键归一（未知字段丢弃、类型不符回落字段 default）。
 * 结果保证脚本读到的永远类型正确。
 */
export function normalizeToolValues(decls: readonly ToolUiDecl[], raw: unknown): ToolValues {
    const out: ToolValues = {}
    const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
    for (const decl of decls) {
        if (decl.kind === 'param') {
            const n = normalizeScalar(decl, r[decl.name])
            out[decl.name] = n !== undefined ? n : decl.default
        }
        else if (decl.kind === 'list') {
            const min = decl.min ?? 0
            const max = decl.max ?? TOOL_UI_LIST_MAX
            const rawArr = Array.isArray(r[decl.name]) ? r[decl.name] as unknown[] : []
            let arr = rawArr.slice(0, max).map(el => normalizeListElement(decl.fields, el))
            while (arr.length < min)
                arr.push(defaultElement(decl.fields))
            // 总 JSON 上限：从尾部裁剪（min 为 0 的常见场景下足够；min>0 的极端超限接受）
            while (arr.length > min && JSON.stringify({ ...out, [decl.name]: arr }).length > TOOL_VALUES_JSON_MAX)
                arr = arr.slice(0, -1)
            out[decl.name] = arr
        }
    }
    return out
}
