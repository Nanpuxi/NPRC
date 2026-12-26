// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { TextTag } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { TagStyle } from "./types"
import { TagStyleChain } from "./chain"
import { defaultTagStyle } from "./defaultTagStyle"
import { SandboxedTagStyle } from "./sandboxHost"
import { getTagStyle, tagStyleRegistryVersion } from "./registry"
import { resolveTagCascadeOwners } from "./owner"

/**
 * 文字标签样式多粒度级联（2026-11-29，仿 docs/diy-sta-style/leveled-chains.md，
 * 设计记录见 docs/diy-tag-style/README.md "级联"小节）：
 * 标签级联 = 本标签链 → forId 归属线路链 → 归属线路组链（含默认分组）→
 * 全局链的拼接，统一走现有 wiring/defer/none 机制，链尾内置 default 兜底。
 *
 * 与车站样式级联的差异（标签侧有意简化）：
 * - **仅 forId 标签参与线/组级级联**：forId 存线路 id（tagStyle/collect.ts 的
 *   forLine 上下文由此构建），归属线路直接由 forId 解析，无"点属于多条线路"
 *   的归属竞争——不需要 staStylePriority；无 forId 的独立标签只走本标签链 +
 *   全局链。
 * - **支线跟随主线**：forId 指向支线（parent 非空）时按族主线参与级联
 *   （与车站样式"支线链不生效"同口径），主线链与主线组均生效。
 *   本标签链不受此规则影响（直接作用于这条标签本身）。
 * - **无 scope/传染**：标签渲染单元只有"单条标签"一种，样式链无单元类别
 *   作用域与 spread 概念（标签样式协议本就没有这两件）。
 * - **标签级链**（2026-12-07）：TextTag.tagStyleChain，四级中最高优先；
 *   无归属解析，直接取标签自己的链。
 * - **显式 'default' = 级联截断符**（2026-12-08）：任一级链含 'default' 即
 *   "级联到此为止"，更低级不再拼接，由内置 default 兜底——"本单元回落内置
 *   默认样式"的表达方式；未注册 id 保持容错降级（只截断本级，级联继续）。
 *
 * 全部字段缺省时与 getActiveTagStyle()（纯全局链）等价，行为不变。
 */

/** 级联条目：样式 + 出处元数据（level/position 供跨级拼接与去重） */
export interface ResolvedTagStyleEntry {
    /** 注册表 key（与样式 id 相同） */
    key: string
    style: TagStyle
    /** 级别：4=标签 3=线路 2=线路组 1=全局（大=优先） */
    level: number
    /** 链内位置（小=靠前） */
    position: number
}

/** 单级链解析产物：条目列表 + 级联截断标记（cut） */
export interface ResolvedTagStyleList {
    entries: ResolvedTagStyleEntry[]
    /** 本级链含显式 'default'（2026-12-08）：级联到此为止，更低级不再拼接——
     *  "本单元回落内置默认样式"的表达方式；未注册 id 不置位（容错降级只截断本级） */
    cut: boolean
}

/**
 * 解析单级链为条目列表（纯函数，不接线、不读 configStore）：
 * 按序取注册表；重复 id 跳过；未注册 id 终止本级解析（其后忽略，级联继续，
 * 链尾隐式 default 兜底）；显式 'default' 除终止本级外另置 cut（级联截断符，
 * 由调用方停止拼接更低级）
 */
export function resolveTagStyleList(chain: string[] | undefined, level: number,
    seen: Set<string>): ResolvedTagStyleList {
    const entries: ResolvedTagStyleEntry[] = []
    const ids = chain ?? []
    for(let i = 0; i < ids.length; i++){
        const id = ids[i]
        if(id === 'default')
            return { entries, cut: true }
        if(seen.has(id))
            continue
        seen.add(id)
        const style = getTagStyle(id)
        if(style === defaultTagStyle)
            break
        entries.push({ key: id, style, level, position: i })
    }
    return { entries, cut: false }
}

/**
 * forId 的级联归属解析与参数分层预合并已抽到 owner.ts（2026-12-09，对标
 * staStyle/owner.ts 的抽法——collect 的参数预合并也引用它们，留在本文件会与
 * sandboxHost→collect 形成循环依赖）；此处再导出保持既有引用路径不变
 */
export { resolveTagCascadeOwners, mergeLeveledTagStyleParams } from "./owner"

/** 标签级联条目：本标签链 → 归属线路链 → 归属线路组链 → 全局链（跨级按
 *  key 去重，同 key 只保留最高级出现；未注册 id 只截断本级；显式 'default'
 *  截断整条级联——其后各级不再拼接，由内置 default 兜底） */
export function cascadeEntriesForTag(t: TextTag): ResolvedTagStyleEntry[] {
    const cfg = useConfigStore().config
    const { line, group } = resolveTagCascadeOwners(t)
    const seen = new Set<string>()
    const entries: ResolvedTagStyleEntry[] = []
    const levels: (string[] | undefined)[] = [
        t.tagStyleChain, line?.tagStyleChain, group?.tagStyleChain, cfg.tagStyleChain
    ]
    for(let lv = 0; lv < levels.length; lv++){
        const r = resolveTagStyleList(levels[lv], 4 - lv, seen)
        entries.push(...r.entries)
        if(r.cut)
            break
    }
    return entries
}

/**
 * 条目列表接线（副作用：重写每个沙箱子样式的 deferTarget——下一个条目，
 * 链尾 = defaultTagStyle；单样式时重置回缺省，清掉上一次链解析的 wiring）。
 * 接线是共享实例上的易失状态，每次取用前即时重接（与 chain.ts 同约定）
 */
export function rewireTagStyleEntries(entries: ResolvedTagStyleEntry[]): void {
    for(let i = 0; i < entries.length; i++){
        const next = i + 1 < entries.length ? entries[i + 1].style : defaultTagStyle
        const s = entries[i].style
        if(s instanceof SandboxedTagStyle)
            s.setDeferTarget(next)
    }
    if(entries.length === 1){
        const last = entries[0].style
        if(last instanceof SandboxedTagStyle)
            last.setDeferTarget(undefined)
    }
}

/** 条目列表的统一入口对象（不接线）：0 个 → defaultTagStyle；1 个 → 该样式；
 *  多个 → TagStyleChain。对象可按条目数组身份缓存 */
export function tagStyleChainObjectOf(entries: ResolvedTagStyleEntry[]): TagStyle {
    if(entries.length === 0)
        return defaultTagStyle
    if(entries.length === 1)
        return entries[0].style
    return new TagStyleChain(entries.map(e => e.style))
}

// ================= 逐标签 memo（标签数量级小，无帧级短路必要） =================

interface TagCascadeMemoEntry {
    refs: unknown[]
    entries: ResolvedTagStyleEntry[]
}

/** 键 = 标签对象（WeakMap，跨存档随标签回收，避免 id 串台） */
let tagEntries = new WeakMap<TextTag, TagCascadeMemoEntry>()

/** 决议输入引用元组：任一引用变化（换引用/换线路/换组/注册表版本）即重算 */
function tagRefs(t: TextTag): unknown[] {
    const cfg = useConfigStore().config
    const { line, group } = resolveTagCascadeOwners(t)
    return [
        t.forId ?? 0, t.tagStyleChain ?? 0, t.tagStyleChain?.length ?? -1,
        line ?? 0, line?.tagStyleChain ?? 0, line?.tagStyleChain?.length ?? -1,
        group ?? 0, group?.tagStyleChain ?? 0, group?.tagStyleChain?.length ?? -1,
        cfg.tagStyleChain ?? 0, cfg.tagStyleChain?.length ?? -1,
        tagStyleRegistryVersion()
    ]
}

function refsEqual(a: unknown[], b: unknown[]): boolean {
    if(a.length !== b.length)
        return false
    for(let i = 0; i < a.length; i++)
        if(a[i] !== b[i])
            return false
    return true
}

/** 标签级联条目（memo）：渲染路径每条标签每帧一次取用，命中 = 一次元组比对 */
export function getTagStyleEntriesForTag(t: TextTag): ResolvedTagStyleEntry[] {
    const refs = tagRefs(t)
    const hit = tagEntries.get(t)
    if(hit && refsEqual(hit.refs, refs))
        return hit.entries
    const entries = cascadeEntriesForTag(t)
    tagEntries.set(t, { refs, entries })
    return entries
}

/** 链对象缓存：TagStyleChain 包装按条目数组身份复用（接线每次取用前刷新） */
let chainObjCache = new WeakMap<ResolvedTagStyleEntry[], TagStyle>()

/** 条目列表 → 已接线的统一入口（recCache/textTagCvsWorker 的逐标签入口） */
export function wiredTagStyleChain(entries: ResolvedTagStyleEntry[]): TagStyle {
    let obj = chainObjCache.get(entries)
    if(!obj){
        obj = tagStyleChainObjectOf(entries)
        chainObjCache.set(entries, obj)
    }
    rewireTagStyleEntries(entries)
    return obj
}

/**
 * 标签的生效样式（已接线）：级联入口。全字段缺省（无 forId、无各级链）
 * 时返回 defaultTagStyle——调用方走直画路径，零录制开销（与全局链时代同语义）
 */
export function getTagStyleForTag(t: TextTag): TagStyle {
    return wiredTagStyleChain(getTagStyleEntriesForTag(t))
}

/** 清空标签级联 memo（undo/协作/整档重置通道调用；下次取用全量重算） */
export function clearTagCascadeMemo(): void {
    tagEntries = new WeakMap()
    chainObjCache = new WeakMap()
}
