// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useConfigStore } from "aarc-core/models/stores/configStore"
import { StaStyleScope, StaStyleSpread } from "aarc-core/models/config"
import { resolveStyleParams, StyleParamValues } from "../recordCanvas/params"
import { StaClusterInfo, StaClusterLayeredCanvas, StaLinkInfo, StaLinkLayeredCanvas, StaMeta, StaPointInfo, StaRenderFrameContext, StaCanvas, StationStyle } from "./types"
import { defaultStaStyle } from "./defaultStaStyle"
import { SandboxedStaStyle } from "./sandboxHost"
import { getStaStyle } from "./registry"
import { ScopedStaStyle, staScopeAllowed, staScopeDedupSig, staScopeHasAnyOff } from "./scope"

/**
 * 样式链（2026-10-23）：多个样式按优先级依次接管渲染——某单元（点/团的槽/链接的槽）
 * 返回空录制/defer 时沿链下传，链尾由内置 default 兜底；显式 none 截断链。
 * 委托传递靠 SandboxedStaStyle.deferTarget 链接（resolveStaStyleChain 解析时重接），
 * 本类只是 worker 侧的统一 StationStyle 入口（id/recVersion 聚合 + 链式 meta）。
 * 文档：docs/diy-sta-style/README.md"样式链"小节。
 */

/** 沙箱样式的认领探针（peekPointClaim）；非沙箱样式无此接口，链 meta 按"无法判定"处理 */
interface StaStyleClaimable {
    peekPointClaim(info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown'
}
function claimOf(style: StationStyle, info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown' {
    const probe = style as Partial<StaStyleClaimable>
    return typeof probe.peekPointClaim === 'function'
        ? probe.peekPointClaim(info)
        : 'unknown'
}

export class StaStyleChain implements StationStyle {
    readonly id: string
    readonly displayName = '样式链'
    /** 录制内容版本 = 各子样式之和：任一子样式录制到达都须触发宿主重录指纹 */
    get recVersion(): number {
        return this.styles.reduce((s, x) => s + (x.recVersion ?? 0), 0)
    }
    /**
     * 团+连线叠放次序（2026-10-27）：取链上第一个声明了 clusterZOrder 的子样式的值；
     * 均不声明 → undefined = 'over'（现状盖顶）。帧全局静态语义，不走逐单元认领
     */
    get clusterZOrder() {
        return this.styles.find(s => s.clusterZOrder)?.clusterZOrder
    }
    constructor(readonly styles: StationStyle[]){
        this.id = 'chain:' + styles.map(s => s.id).join('|')
    }
    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext){
        //委托沿子样式的 deferTarget 链接传递，首样式即整条链
        this.styles[0].drawPoint(info, ctx, frame)
    }
    drawCluster(info: StaClusterInfo, slots: StaClusterLayeredCanvas, frame: StaRenderFrameContext){
        this.styles[0].drawCluster(info, slots, frame)
    }
    drawLink?(info: StaLinkInfo, layers: StaLinkLayeredCanvas, frame: StaRenderFrameContext){
        this.styles[0].drawLink?.(info, layers, frame)
    }
    /**
     * 链式 meta（点级）：第一个"认领"该点的子样式的 meta 生效（content/none = 认领；
     * none 为显式画空，同样截断链）；defer = 下传；unknown = 当帧无法判定（录制
     * 未到达/签名已变），回 {}——同"沙箱录制未到达"语义，宿主站名暂不抑制。
     * 团级 meta 取链首（其余子样式的团 meta 不参与，staNameCvsWorker 只问点级）
     */
    meta(info: StaPointInfo | StaClusterInfo): StaMeta {
        if('outline' in info)
            return this.styles[0].meta(info)
        for(const style of this.styles){
            if(style === defaultStaStyle)
                return defaultStaStyle.meta(info)
            const claim = claimOf(style, info)
            if(claim === 'content' || claim === 'none')
                return style.meta(info)
            if(claim === 'unknown')
                return {}
            //defer → 链中下一个
        }
        return defaultStaStyle.meta(info)
    }
}

/**
 * 单级链解析的输入（2026-11-09 多粒度级联，docs/diy-sta-style/leveled-chains.md）：
 * 各级（点/线/组/全局）的链配置统一抽象；level 为级联/合并的主排序键
 */
export interface StaStyleLevelConfig {
    chain?: string[]
    scopes?: Record<string, StaStyleScope>
    spread?: Record<string, StaStyleSpread>
    /** 级别：4=点 3=线路 2=线路组 1=全局（大=优先） */
    level: number
    /** 该级别所有者的 staStylePriority（Line/LineGroup 字段；点/全局无，缺省 0） */
    priority?: number
}

/**
 * 链解析产物条目：样式（可能被 ScopedStaStyle 包装）+ 出处元数据。
 * 元数据供级联拼接（level/position）与团/链接合并（§4.3 优先级元组：
 * level → priority → position → memberOrder）与传染洪泛（spread）使用
 */
export interface ResolvedStaStyleEntry {
    /** 注册表 key（与样式 id 相同） */
    key: string
    /** 去重键 = key + scope 配置签名（2026-11-11 修订，leveled-chains.md §4.1）：
     *  跨级/合并/prepend 去重均按本键——同 key 不同 scope 配置视为不同条目 */
    dedupKey: string
    style: StationStyle
    level: number
    priority: number
    /** 链内位置（小=靠前） */
    position: number
    /** 该级别链条目的传染性配置（缺省 'off'） */
    spread: StaStyleSpread
    /** 静态判定：该条目 scope 是否允许 'cluster' 类别（团/链接合并的候选过滤） */
    scopeAllowsCluster: boolean
    /** 合并时的成员顺序 / 洪泛时的来源团顺序（优先级元组末位 tiebreak） */
    memberOrder: number
}

/** 单级链解析产物：条目列表 + 级联截断标记（cut） */
export interface ResolvedStaStyleList {
    entries: ResolvedStaStyleEntry[]
    /** 本级链含显式 'default'（2026-12-08）：级联到此为止，更低级不再拼接——
     *  "本单元回落内置默认样式"的表达方式；未注册 id 不置位（容错降级只截断本级） */
    cut: boolean
}

/**
 * 解析单级链为条目列表（纯函数，不接线、不读 configStore）：
 * - 按序取注册表；未注册 id 终止本级解析（其后忽略，级联继续，链尾隐式
 *   default 兜底）；显式 'default' 除终止本级外另置 cut（级联截断符，
 *   由调用方停止拼接更低级）
 * - seen 跨级去重（复合键 = key + scope 配置签名，2026-11-11 修订）：同 key 同 scope
 *   只保留首次（最高级）出现——重复条目无意义且历史上为防同实例 deferTarget 自接；
 *   同 key 不同 scope 视为不同条目（高级顺延可落到低级的同一样式），接线/next 恒指向
 *   更靠后的条目或 default，位置前递不构成环
 * - 单元类别作用域：含取消勾选的样式包 ScopedStaStyle（全勾选的零开销直通）
 */
export function resolveStaStyleList(cfg: StaStyleLevelConfig, seen: Set<string>): ResolvedStaStyleList {
    const entries: ResolvedStaStyleEntry[] = []
    const ids = cfg.chain ?? []
    for(let i = 0; i < ids.length; i++){
        const id = ids[i]
        if(id === 'default')
            return { entries, cut: true }
        const scope = cfg.scopes?.[id]
        const dedupKey = `${id}|${staScopeDedupSig(scope)}`
        if(seen.has(dedupKey))
            continue
        seen.add(dedupKey)
        const style = getStaStyle(id)
        if(style === defaultStaStyle)
            break
        entries.push({
            key: id,
            dedupKey,
            style: staScopeHasAnyOff(scope) ? new ScopedStaStyle(style, scope!) : style,
            level: cfg.level,
            priority: cfg.priority ?? 0,
            position: i,
            spread: cfg.spread?.[id] ?? 'off',
            scopeAllowsCluster: staScopeAllowed(scope, 'cluster'),
            memberOrder: 0
        })
    }
    return { entries, cut: false }
}

/**
 * 条目列表接线（副作用：重写每个沙箱子样式的 deferTarget、每个
 * ScopedStaStyle.next——下一个条目，链尾 = defaultStaStyle；单样式时重置回
 * 缺省，清掉上一次链解析的 wiring）。接线是共享实例上的易失状态，worker
 * 每帧/每单元调用前即时重接（docs/diy-sta-style/leveled-chains.md §2）
 */
export function rewireStaStyleEntries(entries: ResolvedStaStyleEntry[]): void {
    for(let i = 0; i < entries.length; i++){
        const next = i + 1 < entries.length ? entries[i + 1].style : defaultStaStyle
        const s = entries[i].style
        if(s instanceof ScopedStaStyle){
            s.next = next
            if(s.inner instanceof SandboxedStaStyle)
                s.inner.setDeferTarget(next)
        }
        else if(s instanceof SandboxedStaStyle)
            s.setDeferTarget(next)
    }
    if(entries.length === 1){
        //单样式选择：defer 目标重置回 default（清掉上一次链解析的 wiring）
        const last = entries[0].style
        if(last instanceof ScopedStaStyle){
            last.next = defaultStaStyle
            if(last.inner instanceof SandboxedStaStyle)
                last.inner.setDeferTarget(undefined)
        }
        else if(last instanceof SandboxedStaStyle)
            last.setDeferTarget(undefined)
    }
}

/** 条目列表的统一入口对象（不接线）：0 个 → defaultStaStyle；1 个 → 该样式；
 *  多个 → StaStyleChain。对象可按条目数组身份缓存（cascadeRuntime），接线
 *  由 rewireStaStyleEntries 每次使用前刷新 */
export function staStyleChainObjectOf(entries: ResolvedStaStyleEntry[]): StationStyle {
    if(entries.length === 0)
        return defaultStaStyle
    if(entries.length === 1)
        return entries[0].style
    return new StaStyleChain(entries.map(e => e.style))
}

/**
 * 条目列表接线并包装为统一入口（= staStyleChainObjectOf + rewireStaStyleEntries，
 * 副作用见上）。worker 每帧/每单元调用，wiring 即时刷新
 */
export function wireStaStyleEntries(entries: ResolvedStaStyleEntry[]): StationStyle {
    rewireStaStyleEntries(entries)
    return staStyleChainObjectOf(entries)
}

/**
 * 解析全局样式链配置为可渲染的 StationStyle（= 级联的全局级，见
 * docs/diy-sta-style/leveled-chains.md；语义与 2026-10-23 样式链一致）：
 * - chain 非空 → 按序取注册表；未注册 id / 'default' 终止解析（其后忽略，链尾隐式 default 兜底）
 * - chain 为空 → 全部由 defaultStaStyle 绘制
 * - 重复 id 跳过（跨级去重的级内特例）
 * - 单元类别作用域（2026-11-04，config.staStyleChainScopes）：含取消勾选的样式
 *   包 ScopedStaStyle，被禁类别逐单元顺延到链上下一个（全勾选的零开销直通）
 * 副作用：重写每个沙箱子样式的 deferTarget（见 wireStaStyleEntries）
 */
export function resolveStaStyleChain(chain?: string[]): StationStyle {
    const cfg = useConfigStore().config
    return wireStaStyleEntries(resolveStaStyleList({
        chain, scopes: cfg.staStyleChainScopes, spread: cfg.staStyleChainSpread, level: 1
    }, new Set()).entries)
}

/** worker 统一入口：按当前 config 解析生效样式（链或单样式） */
export function getActiveStaStyle(): StationStyle {
    return resolveStaStyleChain(useConfigStore().config.staStyleChain)
}

/**
 * 生效链各级样式的全局决议参数（2026-11，docs/diy-style-params/README.md）：
 * 外层录制指纹（clusterCvsWorker/pointLinkCvsWorker 的 recFingerprint）的组成
 * 部分——团/链接无单元级来源（其绘制只看全局值；成员点级覆盖经 info.pts 进
 * 沙箱内部 stamp），链 defer 时任一子样式的全局参数都可能影响最终录制，故逐
 * 子样式按其声明与全局值决议后全部进指纹。未声明参数的样式贡献 {}（零开销）。
 * 注意与 SandboxedStaStyle.effectiveParams 保持同一决议口径（内部 stamp 用）
 */
export function resolveStaChainParams(style: StationStyle): StyleParamValues[] {
    const styles = style instanceof StaStyleChain ? style.styles : [style]
    const cfg = useConfigStore().config.staStyleParams
    return styles.map(s => resolveStyleParams(s.paramDecls, cfg[s.id], undefined))
}

/** 当前生效链上的全部沙箱样式（导出前等待录制排空用；无自定义样式时为空数组）。
 *  包壳（ScopedStaStyle）的解壳取内层判定 */
export function getActiveSandboxedStaStyles(): SandboxedStaStyle[] {
    const active = getActiveStaStyle()
    const styles = active instanceof StaStyleChain ? active.styles : [active]
    return styles
        .map(s => s instanceof ScopedStaStyle ? s.inner : s)
        .filter((s): s is SandboxedStaStyle => s instanceof SandboxedStaStyle)
}
