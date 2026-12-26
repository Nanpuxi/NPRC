// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint, Line, LineGroup } from "aarc-core/models/save"
import { StaStyleScope, StaStyleSpread } from "aarc-core/models/config"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { StyleParamDecl, StyleParamValues, resolveStyleParams } from "../recordCanvas/params"
import { StyleParamRowNote, collectStyleClaimNotes } from "../recordCanvas/paramRowNotes"
import { getStaStyle, staStyleRecsVersion, staStyleRegistryVersion } from "./registry"
import { defaultStaStyle } from "./defaultStaStyle"
import { staScopeCheckboxDefs } from "./scope"
import { getStaStyleOwnerGroup, getStaStyleOwnerLine, getStaStyleFamilyMainLines } from "./owner"
import { defaultLineGroupOf } from "./defaultGroup"
import { getStaStyleForPoint, getStaStyleSpread } from "./cascadeRuntime"
import { StaStyleChain } from "./chain"
import { collectPointInfo } from "./collect"
import { StaPointInfo } from "./types"

/**
 * 级联预览（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.2）：
 * describeStaStyleCascade 产出"本层未接管的渲染将依次交由谁"的纯数据描述，
 * 三处 UI（点/线路/线路组各自的样式区块）只渲染本产物，不做任何决议；
 * 本函数同时是单测断言对象。决议规则本身与渲染同源（owner.ts 归属查询 +
 * cascadeRuntime 传染洪泛），保证预览与实际渲染一致。
 */

export type StaCascadeLevelKey = 'point' | 'line' | 'group' | 'global'

/** 预览单层的一个链条目 */
export interface StaCascadePreviewItem {
    /** 注册表 key（'default' 或 'res:{条目id}'） */
    key: string
    /** 显示名（已加载 = 样式 displayName；未加载 = 存档条目名或占位） */
    name: string
    /** 是否已注册/加载（未注册 id 在解析时截断本级链，UI 可标注） */
    loaded: boolean
    /** 该条目的单元类别作用域（undefined = 全勾选） */
    scopes: StaStyleScope | undefined
    /** 该条目的传染性配置（缺省 'off'） */
    spread: StaStyleSpread
    /** spread 与 scope 的矛盾组合警告（§4.4 D5 推论） */
    warnings: string[]
    /** 位于本级 'default' 之后：解析时忽略（显式默认截断本级） */
    ignored?: boolean
}

/** 线路级候选（换乘点的级联预览列出全部候选及其优先级、高亮生效者） */
export interface StaCascadeCandidate {
    name: string
    /** staStylePriority（缺省 0） */
    priority: number
    /** 是否设置了链（未设链的线路不参与线路级归属竞争） */
    hasChain: boolean
    /** 是否为当前生效的线路级归属 */
    effective: boolean
}

/** 预览单层 */
export interface StaCascadePreviewLevel {
    level: StaCascadeLevelKey
    /** 层标签（'本点'/'所属线路'/'所属线路组'/'本线路'/'本线路组'/'全局'） */
    label: string
    /** 归属所有者名（线路名/组名；点/全局层无） */
    ownerName?: string
    /** 本层是否设置了链（chain 非空）；false → UI 显示"未设置，顺延" */
    set: boolean
    items: StaCascadePreviewItem[]
    /** 认领范围摘要：该级全部条目 scope 允许类别的并集（def 顺序的标签） */
    scopeSummary: string[]
    /** 并集覆盖全部类别（或未设置）→ true，UI 不显示"仅接管"标注 */
    scopeFull: boolean
    /** 线路级候选（仅点级目标且属于多个线路族时给出） */
    candidates?: StaCascadeCandidate[]
    /** 本层链含显式 'default'：级联到此为止，更低级不再顺延（2026-12-08） */
    cutsBelow?: boolean
    /** 本层被上级链的显式 'default' 截断：不参与级联（2026-12-08） */
    cutOff?: boolean
    /** 附注（兜底规则说明 / 支线提示等） */
    note?: string
}

/** 点级目标的感染态（§4.4）：本点被哪些获胜者经传染前置接管 */
export interface StaCascadeInfection {
    name: string
    spread: 'cluster' | 'link'
}

export interface StaCascadePreview {
    levels: StaCascadePreviewLevel[]
    infection: StaCascadeInfection[]
}

export type StaCascadeTarget =
    { kind: 'point', pt: ControlPoint } |
    { kind: 'line', line: Line } |
    { kind: 'group', group: LineGroup }

type StaChainOwnerLike = {
    staStyleChain?: string[]
    staStyleChainScopes?: Record<string, StaStyleScope>
    staStyleChainSpread?: Record<string, StaStyleSpread>
}

function describeName(key: string): { name: string, loaded: boolean } {
    if(key === 'default')
        return { name: '默认样式', loaded: true }
    const style = getStaStyle(key)
    if(style !== defaultStaStyle)
        return { name: style.displayName || key, loaded: true }
    const id = Number(key.replace(/^res:/, ''))
    const entry = useSaveStore().save?.staStyles?.find(x => x.id === id)
    return { name: entry?.name || `样式#${id}`, loaded: false }
}

/** spread 与 scope 的矛盾组合警告（§4.4 D5 推论） */
function itemWarnings(scopes: StaStyleScope | undefined, spread: StaStyleSpread): string[] {
    const warnings: string[] = []
    if(spread !== 'off' && scopes?.clusterMember === false){
        if(spread === 'cluster')
            warnings.push('传染性「团内」与「车站团成员」未勾选矛盾：等同不传染')
        else
            warnings.push('「车站团成员」未勾选：传染性「点连接」只统一团/链接的团级绘制')
    }
    return warnings
}

function describeLevel(level: StaCascadeLevelKey, label: string,
    owner: StaChainOwnerLike | undefined, ownerName?: string): StaCascadePreviewLevel {
    const chain = owner?.staStyleChain
    const set = !!chain?.length
    let afterDefault = false
    const items: StaCascadePreviewItem[] = (chain ?? []).map(key => {
        const scopes = owner?.staStyleChainScopes?.[key]
        const spread = owner?.staStyleChainSpread?.[key] ?? 'off'
        const item: StaCascadePreviewItem = {
            key,
            ...describeName(key),
            scopes,
            spread,
            warnings: itemWarnings(scopes, spread),
            ignored: afterDefault || undefined
        }
        if(key === 'default')
            afterDefault = true
        return item
    })
    //认领范围摘要 = 该级全部条目允许类别的并集（def 顺序）
    const allowed = new Set<string>()
    for(const it of items)
        for(const d of staScopeCheckboxDefs)
            if(it.scopes?.[d.key] !== false)
                allowed.add(d.key)
    const scopeFull = !set || allowed.size === staScopeCheckboxDefs.length
    const scopeSummary = scopeFull
        ? []
        : staScopeCheckboxDefs.filter(d => allowed.has(d.key)).map(d => d.label)
    return { level, label, ownerName, set, items, scopeSummary, scopeFull }
}

function globalLevel(): StaCascadePreviewLevel {
    const cfg = useConfigStore().config
    return describeLevel('global', '全局', {
        staStyleChain: cfg.staStyleChain,
        staStyleChainScopes: cfg.staStyleChainScopes,
        staStyleChainSpread: cfg.staStyleChainSpread
    })
}

/** 显式 'default' 级联截断标注（2026-12-08）：截断层置 cutsBelow，
 *  其后各级置 cutOff（与 cascade.ts 的 cut 语义同源） */
function applyDefaultCut(levels: StaCascadePreviewLevel[]): void {
    let cut = false
    for(const lv of levels){
        if(cut){
            lv.cutOff = true
            continue
        }
        if(lv.items.some(it => it.key === 'default')){
            lv.cutsBelow = true
            cut = true
        }
    }
}

/** 点级目标的级联预览：本点 → 所属线路（含候选与优先级）→ 所属线路组 → 全局；
 *  附传染感染态（§4.4，与渲染同源的洪泛结果） */
function describePoint(pt: ControlPoint): StaCascadePreview {
    const levels: StaCascadePreviewLevel[] = [
        describeLevel('point', '本点', pt)
    ]
    const ownerLine = getStaStyleOwnerLine(pt.id)
    const ownerGroup = getStaStyleOwnerGroup(pt.id)
    const lineLevel = describeLevel('line', '所属线路', ownerLine,
        ownerLine?.name || (ownerLine ? '未命名线路' : undefined))
    //换乘点（属于多个线路族）：列出全部候选线路及其优先级，高亮生效者（§7.2）
    const candidates = getStaStyleFamilyMainLines(pt.id)
    if(candidates.length > 1){
        lineLevel.candidates = candidates.map(l => ({
            name: l.name || '未命名线路',
            priority: l.staStylePriority ?? 0,
            hasChain: !!l.staStyleChain?.length,
            effective: ownerLine?.id === l.id
        }))
        if(lineLevel.candidates.every(c => c.priority === 0))
            lineLevel.note = ownerLine
                ? `本点属于多条线路：线路级取「${lineLevel.ownerName}」（族内主线兜底，可在各线路设置中用样式优先级调整）`
                : '本点属于多条线路：设链线路均未设置优先级时，按族内主线兜底'
    }
    levels.push(lineLevel)
    levels.push(describeLevel('group', '所属线路组', ownerGroup,
        ownerGroup?.name || (ownerGroup ? '未命名组' : undefined)))
    levels.push(globalLevel())
    applyDefaultCut(levels)
    //感染态：本点被传染前置的获胜者（与渲染同源的洪泛结果）
    const infection: StaCascadeInfection[] = []
    for(const e of getStaStyleSpread().pointPrepends.get(pt.id) ?? []){
        if(e.spread === 'off')
            continue
        infection.push({ name: describeName(e.key).name, spread: e.spread })
    }
    return { levels, infection }
}

/** 线路级目标的级联预览：本线路 → 所属线路组 → 全局；支线附"跟随主线"提示（§7.2） */
function describeLine(line: Line): StaCascadePreview {
    const levels: StaCascadePreviewLevel[] = []
    const lineLevel = describeLevel('line', '本线路', line)
    if(line.parent !== undefined){
        const save = useSaveStore().save
        const main = save?.lines.find(l => l.id === line.parent)
        lineLevel.note = `本线路为支线：车站样式跟随主线「${main?.name || '未命名线路'}」，此处设置不生效`
    }
    levels.push(lineLevel)
    const save = useSaveStore().save
    //未指派组的线路属于默认分组：组级预览同样给出默认分组层（未设置时该层为空链）
    const group = line.group === undefined
        ? defaultLineGroupOf(useConfigStore().config.lineGroupDefault)
        : save?.lineGroups?.find(g => g.id === line.group)
    levels.push(describeLevel('group', '所属线路组', group,
        group?.name || (group ? '未命名组' : undefined)))
    levels.push(globalLevel())
    applyDefaultCut(levels)
    return { levels, infection: [] }
}

/** 组级目标的级联预览：本线路组 → 全局 */
function describeGroup(group: LineGroup): StaCascadePreview {
    const levels = [describeLevel('group', '本线路组', group), globalLevel()]
    applyDefaultCut(levels)
    return { levels, infection: [] }
}

/**
 * 级联预览的纯描述（§7.2）：返回目标（点/线路/线路组）的各级链摘要、
 * 归属候选、感染态与附注；UI 只渲染，单测直接断言本产物
 */
export function describeStaStyleCascade(target: StaCascadeTarget): StaCascadePreview {
    // 同 staStyleLeveledParamDecls：describeName 的 getStaStyle 非响应式，借注册表
    // 版本建立依赖，样式加载态变化时预览的 loaded/名称同步刷新
    void staStyleRegistryVersion()
    if(target.kind === 'point')
        return describePoint(target.pt)
    if(target.kind === 'line')
        return describeLine(target.line)
    return describeGroup(target.group)
}

// ================= 线/组级参数编辑入口的纯函数支撑（2026-11-10，§9.4 UI 落地） =================

/** 参数声明并集的一行（声明 + 所属样式 id；fallback 决议按样式取全局值） */
export interface StaStyleParamDeclRow {
    decl: StyleParamDecl
    styleId: string
}

/**
 * 级联各层链的参数声明并集（线/组级参数编辑入口用）：逐层按解析语义截断
 * （未注册 id 终止本层；显式 'default' 终止本层且更低层不再参与——级联截断），
 * scope='global' 的声明不出现在单元级入口；同名声明合并、链序优先（与点级
 * 表单"取并集不做认领过滤"同口径——给未被认领的样式设参数只是不生效，无害）
 */
export function staStyleLeveledParamDecls(chainsPerLevel: readonly (string[] | undefined)[]): StaStyleParamDeclRow[] {
    // 读注册表版本建立响应式依赖：沙箱样式异步加载完成/重载（register/unregister）
    // 时本并集须重算（getStaStyle 是非响应式 Map 读，无此依赖面板会停留在加载中态）
    void staStyleRegistryVersion()
    const rows: StaStyleParamDeclRow[] = []
    const seen = new Set<string>()
    outer: for(const chain of chainsPerLevel){
        for(const key of chain ?? []){
            if(key === 'default')
                break outer
            const style = getStaStyle(key)
            if(style === defaultStaStyle)
                break
            for(const d of style.paramDecls ?? []){
                if(d.scope === 'global' || seen.has(d.name))
                    continue
                seen.add(d.name)
                rows.push({ decl: d, styleId: style.id })
            }
        }
    }
    return rows
}

/**
 * 线/组级参数表单的 fallback（本层未设置时的显示值 = 下一层决议值）：逐声明按
 * "下层单元值 ?? 全局值 ?? 声明默认"决议。lowerUnitValues：线级表单传所属组
 * 的 staStyleParams（无则 undefined）；组级表单传 undefined（下层即全局）
 */
export function staStyleParamFallbacksOf(rows: readonly StaStyleParamDeclRow[],
    lowerUnitValues: StyleParamValues | undefined): StyleParamValues {
    const cfg = useConfigStore().config.staStyleParams
    const out: StyleParamValues = {}
    for(const r of rows)
        out[r.decl.name] = resolveStyleParams([r.decl], cfg[r.styleId], lowerUnitValues)[r.decl.name]
    return out
}

// ================= 参数行"来源样式/接管状态"标注（2026-12-08，diy/todo/param-item-display.md） =================

/** 样式 id → 显示名（线/组面板"来源样式"标注用；已加载 = displayName，未加载 = 存档条目名/占位） */
export function staStyleNameOf(styleId: string): string {
    return describeName(styleId).name
}

/**
 * 点级参数表单的逐样式接管标注：对编辑中点以运行时探针（peekPointClaim，
 * 含 ScopedStaStyle 的 scope 顺延）按链序判定链上每个样式此刻是否接管本点的
 * 点级绘制——'unknown'（录制未到达/信息签名已变）记 pending，借
 * staStyleRecsVersion 在录制到达后自然刷新；非沙箱样式无探针记 unavailable。
 * 标注粒度到样式级：同一样式声明的多个参数共享同一接管结论。
 * 线/组面板无单一单元实例（管辖多个点且各类别可能不同），v1 不提供本函数
 * 的对应物——只标注来源样式名（staStyleNameOf），接管结论见各点面板
 */
export function staStyleClaimNotesForPoint(pt: ControlPoint): Record<string, StyleParamRowNote> {
    // 响应式依赖：注册表版本（样式加载/卸载）+ 录制新鲜度（探针缓存到达）
    void staStyleRegistryVersion()
    void staStyleRecsVersion()
    const active = getStaStyleForPoint(pt)
    if(active === defaultStaStyle)
        return {}
    const styles = active instanceof StaStyleChain ? active.styles : [active]
    const info = collectPointInfo(pt)
    return collectStyleClaimNotes(styles, s => {
        const probe = s as Partial<{ peekPointClaim(info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown' }>
        return typeof probe.peekPointClaim === 'function'
            ? () => probe.peekPointClaim!(info)
            : undefined
    })
}
