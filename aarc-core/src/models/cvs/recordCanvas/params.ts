// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 样式参数（style params）机制层（docs/diy-style-params/README.md）。
 * 领域无关，staStyle/tagStyle 共用：样式脚本在 register 对象上静态声明参数
 * （随 styleMeta 握手传达，经 validateStyleParamDecls 校验），用户值分全局
 * （config，按注册表 key）与单元级（存档对象上）两层存储，绘制/ meta 时按
 * "单元级覆盖 ?? 全局值 ?? 声明默认值"决议（resolveStyleParams）后传给脚本。
 *
 * 参数值只能是 JSON 标量（StyleParamValue）：可结构化克隆（进出沙箱）、
 * 可 JSON 序列化（进录制签名/存档/diff）。
 */

/** 参数值：仅 JSON 标量 */
export type StyleParamValue = number | boolean | string

/** 参数值的存储形态（config 全局层 / 存档对象单元层共用） */
export type StyleParamValues = Record<string, StyleParamValue>

/**
 * 参数作用域：global=仅全局可设；unit=仅单元级可设；
 * both（缺省）= 全局可设 + 单元级可覆盖
 */
export type StyleParamScope = 'global' | 'unit' | 'both'

interface StyleParamDeclBase {
    /** 参数键（字母开头的标识符，样式内唯一） */
    name: string
    /** UI 显示名；缺省用 name */
    label?: string
    /** UI 辅助说明 */
    description?: string
    /** 作用域（缺省 both） */
    scope?: StyleParamScope
    /**
     * 团内语义（staStyle 团级/链接级决议用；tagStyle 无团概念，忽略）：
     * true（缺省）= 团内唯一——宿主团级决议自动取"成员点覆盖中首个有效值 ?? 全局
     * 值 ?? 声明默认"，用户编辑任一成员全团一致跟随；false = 团内可不同——团级
     * params 只看全局值，成员差异由脚本经 info.pts[i].styleParams 自行聚合
     * （聚合语义为创作者契约，需写进样式文档）
     */
    clusterUnique?: boolean
}

export type StyleParamDecl = StyleParamDeclBase & (
    | { type: 'number', default: number, min?: number, max?: number, step?: number }
    | { type: 'boolean', default: boolean }
    /** 值为 '#rrggbb' 等色值字符串（UI 给取色器；渲染层弱校验，见 resolve） */
    | { type: 'color', default: string }
    | { type: 'enum', default: string, options: { value: string, label?: string }[] }
    | { type: 'string', default: string, maxLength?: number }
)

/** 声明条数上限（防失控脚本撑爆握手与 UI） */
export const STYLE_PARAM_DECL_LIMIT = 64
/** 参数名/选项值长度上限 */
const NAME_LIMIT = 64
/** label/description 长度上限 */
const LABEL_LIMIT = 200
const DESCRIPTION_LIMIT = 2000
/** string 参数值缺省长度上限（声明可用 maxLength 覆盖，不得超过本值） */
export const STYLE_PARAM_STRING_MAX = 1000
/** enum 选项数上限 */
const ENUM_OPTIONS_LIMIT = 64

const NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/

/**
 * 单元级原始参数记录摊平为纯标量（送入沙箱/进签名前调用）：存档对象挂在响应式
 * 树上（Proxy 无法结构化克隆），且存档可能被手工编辑——非标量值防御性丢弃。
 * staStyle（stripPointInfo）与 tagStyle（stripTagInfo）共用
 */
export function stripStyleParamValues(raw: StyleParamValues | undefined): StyleParamValues | undefined {
    if(!raw)
        return undefined
    const out: StyleParamValues = {}
    for(const k of Object.keys(raw)){
        const v = raw[k]
        if(typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string')
            out[k] = v
    }
    return out
}

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v)
}

function validateOne(raw: unknown, index: number): { decl?: StyleParamDecl, error?: string } {
    const at = `第 ${index + 1} 项`
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return { error: `${at}：必须是对象` }
    const d = raw as Record<string, unknown>
    if (typeof d.name !== 'string' || !NAME_PATTERN.test(d.name) || d.name.length > NAME_LIMIT)
        return { error: `${at}：name 必须是字母开头的标识符（≤${NAME_LIMIT} 字符）` }
    if (d.label !== undefined && (typeof d.label !== 'string' || d.label.length > LABEL_LIMIT))
        return { error: `${at}（${d.name}）：label 必须是 ≤${LABEL_LIMIT} 字符的字符串` }
    if (d.description !== undefined && (typeof d.description !== 'string' || d.description.length > DESCRIPTION_LIMIT))
        return { error: `${at}（${d.name}）：description 必须是 ≤${DESCRIPTION_LIMIT} 字符的字符串` }
    if (d.scope !== undefined && d.scope !== 'global' && d.scope !== 'unit' && d.scope !== 'both')
        return { error: `${at}（${d.name}）：scope 必须是 'global'|'unit'|'both'` }
    if (d.clusterUnique !== undefined && typeof d.clusterUnique !== 'boolean')
        return { error: `${at}（${d.name}）：clusterUnique 必须是布尔值` }
    const base: StyleParamDeclBase = {
        name: d.name,
        label: d.label as string | undefined,
        description: d.description as string | undefined,
        scope: d.scope as StyleParamScope | undefined,
        clusterUnique: d.clusterUnique as boolean | undefined
    }
    switch (d.type) {
        case 'number': {
            if (!isFiniteNumber(d.default))
                return { error: `${at}（${d.name}）：number 的 default 必须是有限数值` }
            if (d.min !== undefined && !isFiniteNumber(d.min))
                return { error: `${at}（${d.name}）：min 必须是有限数值` }
            if (d.max !== undefined && !isFiniteNumber(d.max))
                return { error: `${at}（${d.name}）：max 必须是有限数值` }
            if (d.min !== undefined && d.max !== undefined && (d.min as number) > (d.max as number))
                return { error: `${at}（${d.name}）：min 不能大于 max` }
            if (d.step !== undefined && (!isFiniteNumber(d.step) || (d.step as number) <= 0))
                return { error: `${at}（${d.name}）：step 必须是正的有限数值` }
            return { decl: { ...base, type: 'number', default: d.default, min: d.min as number | undefined, max: d.max as number | undefined, step: d.step as number | undefined } }
        }
        case 'boolean': {
            if (typeof d.default !== 'boolean')
                return { error: `${at}（${d.name}）：boolean 的 default 必须是布尔值` }
            return { decl: { ...base, type: 'boolean', default: d.default } }
        }
        case 'color': {
            if (typeof d.default !== 'string')
                return { error: `${at}（${d.name}）：color 的 default 必须是字符串` }
            return { decl: { ...base, type: 'color', default: d.default } }
        }
        case 'enum': {
            if (!Array.isArray(d.options) || d.options.length === 0 || d.options.length > ENUM_OPTIONS_LIMIT)
                return { error: `${at}（${d.name}）：enum 的 options 必须是 1~${ENUM_OPTIONS_LIMIT} 项的数组` }
            const options: { value: string, label?: string }[] = []
            const seen = new Set<string>()
            for (const [i, o] of d.options.entries()) {
                if (!o || typeof o !== 'object' || typeof (o as { value?: unknown }).value !== 'string'
                    || ((o as { value: string }).value).length > NAME_LIMIT)
                    return { error: `${at}（${d.name}）：options[${i}] 必须有 ≤${NAME_LIMIT} 字符的字符串 value` }
                const opt = o as { value: string, label?: unknown }
                if (seen.has(opt.value))
                    return { error: `${at}（${d.name}）：options 的 value 重复（${opt.value}）` }
                if (opt.label !== undefined && (typeof opt.label !== 'string' || opt.label.length > LABEL_LIMIT))
                    return { error: `${at}（${d.name}）：options[${i}].label 必须是 ≤${LABEL_LIMIT} 字符的字符串` }
                seen.add(opt.value)
                options.push({ value: opt.value, label: opt.label as string | undefined })
            }
            if (typeof d.default !== 'string' || !seen.has(d.default))
                return { error: `${at}（${d.name}）：enum 的 default 必须是 options 中的 value` }
            return { decl: { ...base, type: 'enum', default: d.default, options } }
        }
        case 'string': {
            if (typeof d.default !== 'string')
                return { error: `${at}（${d.name}）：string 的 default 必须是字符串` }
            if (d.maxLength !== undefined && (!isFiniteNumber(d.maxLength) || (d.maxLength as number) <= 0 || (d.maxLength as number) > STYLE_PARAM_STRING_MAX))
                return { error: `${at}（${d.name}）：maxLength 必须是 1~${STYLE_PARAM_STRING_MAX} 的数值` }
            if ((d.maxLength as number | undefined) !== undefined && d.default.length > (d.maxLength as number))
                return { error: `${at}（${d.name}）：default 长度超过 maxLength` }
            if (d.maxLength === undefined && d.default.length > STYLE_PARAM_STRING_MAX)
                return { error: `${at}（${d.name}）：default 长度超过 ${STYLE_PARAM_STRING_MAX}` }
            return { decl: { ...base, type: 'string', default: d.default, maxLength: d.maxLength as number | undefined } }
        }
        default:
            return { error: `${at}（${d.name}）：type 必须是 'number'|'boolean'|'color'|'enum'|'string'` }
    }
}

/**
 * 校验单个参数声明（供样式 params 列表校验与自定义工具 UI 声明复用；
 * 后者对 param 项与 list 字段逐项调用本函数）
 */
export function validateStyleParamDeclOne(raw: unknown, index: number): { decl?: StyleParamDecl, error?: string } {
    return validateOne(raw, index)
}

/**
 * 校验样式声明的参数列表（握手时调用，声明来自不可信脚本）。
 * 逐项校验：合法项入 decls（按声明顺序），非法项入 errors 并丢弃——
 * 非致命降级，与 clusterZOrder 的"非法值 warn 按缺省"先例一致（调用方负责 warn）。
 */
export function validateStyleParamDecls(raw: unknown): { decls: StyleParamDecl[], errors: string[] } {
    if (raw === undefined || raw === null)
        return { decls: [], errors: [] }
    if (!Array.isArray(raw))
        return { decls: [], errors: ['params 必须是数组'] }
    const decls: StyleParamDecl[] = []
    const errors: string[] = []
    const seen = new Set<string>()
    raw.forEach((item, i) => {
        if (decls.length >= STYLE_PARAM_DECL_LIMIT) {
            errors.push(`声明条数超过上限 ${STYLE_PARAM_DECL_LIMIT}，其后项已丢弃`)
            return
        }
        const { decl, error } = validateOne(item, i)
        if (error) {
            errors.push(error)
            return
        }
        if (seen.has(decl!.name)) {
            errors.push(`第 ${i + 1} 项（${decl!.name}）：参数名重复，已丢弃`)
            return
        }
        seen.add(decl!.name)
        decls.push(decl!)
    })
    return { decls, errors }
}

/**
 * 单层取值：值存在且类型有效 → ok（number 钳到 [min,max]，string 截断到上限）；
 * 缺省（undefined/null）或类型无效 → not ok（视为该层未设置，落到下一层）
 */
function resolveOne(decl: StyleParamDecl, v: unknown): { ok: true, value: StyleParamValue } | { ok: false } {
    if (v === undefined || v === null)
        return { ok: false }
    switch (decl.type) {
        case 'number': {
            if (!isFiniteNumber(v))
                return { ok: false }
            let n = v
            if (decl.min !== undefined && n < decl.min) n = decl.min
            if (decl.max !== undefined && n > decl.max) n = decl.max
            return { ok: true, value: n }
        }
        case 'boolean':
            return typeof v === 'boolean' ? { ok: true, value: v } : { ok: false }
        case 'color':
            return typeof v === 'string' ? { ok: true, value: v } : { ok: false }
        case 'enum':
            return typeof v === 'string' && decl.options.some(o => o.value === v) ? { ok: true, value: v } : { ok: false }
        case 'string': {
            if (typeof v !== 'string')
                return { ok: false }
            const cap = decl.maxLength ?? STYLE_PARAM_STRING_MAX
            return { ok: true, value: v.length > cap ? v.slice(0, cap) : v }
        }
    }
}

/**
 * 按声明决议有效参数值：单元级覆盖 ?? 全局值 ?? 声明默认值。
 * 某层的值类型无效（如 number 参数收到字符串/NaN）视为该层未设置，落到下一层；
 * 有效但越界的 number 钳到 [min,max]。只含声明过的键；scope 为 'unit' 的忽略
 * 全局值、为 'global' 的忽略单元级值。输出键顺序 = 声明顺序（JSON 稳定，
 * 可直接进录制签名）。
 */
export function resolveStyleParams(
    decls: readonly StyleParamDecl[] | undefined,
    globalValues: StyleParamValues | undefined,
    unitValues: StyleParamValues | undefined
): StyleParamValues {
    const out: StyleParamValues = {}
    if (!decls)
        return out
    for (const d of decls) {
        let value: StyleParamValue | undefined
        if (d.scope !== 'global') {
            const r = resolveOne(d, unitValues?.[d.name])
            if (r.ok) value = r.value
        }
        if (value === undefined && d.scope !== 'unit') {
            const r = resolveOne(d, globalValues?.[d.name])
            if (r.ok) value = r.value
        }
        if (value === undefined) {
            // 声明已经过校验，default 类型恒有效；钳制/截断兜底（如 default 越界）
            const r = resolveOne(d, d.default)
            value = r.ok ? r.value : d.default
        }
        out[d.name] = value
    }
    return out
}

/**
 * 团级参数决议（staStyle drawCluster/drawCluster meta 用；2026-11-03
 * clusterUnique 机制）：团是动态形成的、无存储实体，分两种语义——
 * - clusterUnique !== false（缺省，团内唯一）：取"成员点覆盖中首个有效值（按
 *   传入顺序 = collect 稳定序，确定性）?? 全局值 ?? 声明默认"——用户编辑任一
 *   成员全团一致跟随，成员关系变化天然适配（渲染时谁在团里谁参与决议）
 * - clusterUnique === false（显式可不同）：只看全局值（同 v1），成员原始覆盖
 *   交脚本经 info.pts[i].styleParams 自行聚合
 * scope 过滤与 resolveStyleParams 同（global 声明忽略成员值、unit 声明忽略全局值）。
 * 成员原始覆盖未过决议，逐项 resolveOne 类型防御/钳制。输出键顺序 = 声明顺序。
 */
export function resolveClusterStyleParams(
    decls: readonly StyleParamDecl[] | undefined,
    globalValues: StyleParamValues | undefined,
    memberValuesList: readonly (StyleParamValues | undefined)[]
): StyleParamValues {
    const out: StyleParamValues = {}
    if (!decls)
        return out
    for (const d of decls) {
        let value: StyleParamValue | undefined
        if (d.scope !== 'global' && d.clusterUnique !== false) {
            for (const mv of memberValuesList) {
                const r = resolveOne(d, mv?.[d.name])
                if (r.ok) {
                    value = r.value
                    break
                }
            }
        }
        if (value === undefined && d.scope !== 'unit') {
            const r = resolveOne(d, globalValues?.[d.name])
            if (r.ok) value = r.value
        }
        if (value === undefined) {
            const r = resolveOne(d, d.default)
            value = r.ok ? r.value : d.default
        }
        out[d.name] = value
    }
    return out
}
