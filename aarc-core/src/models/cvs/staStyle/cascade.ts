// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint, ControlPointLinkType } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { ResolvedStaStyleEntry, StaStyleLevelConfig, resolveStaStyleList, wireStaStyleEntries } from "./chain"
import { getStaStyleOwnerGroup, getStaStyleOwnerLine } from "./owner"
import { StationStyle } from "./types"

// 归属判定已抽到 owner.ts（collect 的参数分层预合并也引用它，避免循环依赖）；
// 此处再导出保持批次 A 的既有引用路径不变
export { getStaStyleOwnerLine, getStaStyleOwnerGroup } from "./owner"

/**
 * 多粒度级联决议（2026-11-09 批次 A，docs/diy-sta-style/leveled-chains.md）：
 * - 点级联 = 点链 → 代表线路链 → 代表线路组链 → 全局链的拼接（§4.1/§4.2）；
 * - 团/链接归属 = 全体成员（链接为两端点）级联按优先级元组竞争合并（§4.3/§4.5）；
 * - 传染性 = 团获胜者按 spread 把自身前置进被感染单元的级联（§4.4）。
 * 全部字段缺省时与 getActiveStaStyle()（纯全局链）等价，行为不变。
 */

type StaStyleChainOwner = {
    staStyleChain?: string[]
    staStyleChainScopes?: StaStyleLevelConfig['scopes']
    staStyleChainSpread?: StaStyleLevelConfig['spread']
}
function levelConfigOf(owner: StaStyleChainOwner, level: number, priority?: number): StaStyleLevelConfig {
    return {
        chain: owner.staStyleChain, scopes: owner.staStyleChainScopes,
        spread: owner.staStyleChainSpread, level, priority
    }
}

/**
 * 点的完整级联条目（§4.1/§4.2）：传染前置（绝对排最前，§4.4）→ 点链 →
 * 代表线路链 → 代表线路组链 → 全局链；seen 跨级去重按 dedupKey（key + scope
 * 配置签名，2026-11-11 修订——同 key 不同 scope 配置视为不同条目）。
 * 任一级链含显式 'default' 即截断级联（2026-12-08）：更低级不再拼接，
 * 内置 default 兜底；未注册 id 只截断本级（容错降级）。
 * 本函数是团/链接合并与洪泛的基础件，此处**不含**本点被传染的前置
 * （前置是洪泛的输出，由调用方按单元传入，避免循环）
 */
export function cascadeEntriesForPoint(pt: ControlPoint, prepend?: ResolvedStaStyleEntry[]): ResolvedStaStyleEntry[] {
    const cfg = useConfigStore().config
    const seen = new Set<string>()
    const entries: ResolvedStaStyleEntry[] = []
    for(const e of prepend ?? []){
        if(seen.has(e.dedupKey))
            continue
        seen.add(e.dedupKey)
        entries.push(e)
    }
    const levels: StaStyleLevelConfig[] = [levelConfigOf(pt, 4)]
    const line = getStaStyleOwnerLine(pt.id)
    if(line)
        levels.push(levelConfigOf(line, 3, line.staStylePriority))
    const group = getStaStyleOwnerGroup(pt.id)
    if(group)
        levels.push(levelConfigOf(group, 2, group.staStylePriority))
    levels.push({
        chain: cfg.staStyleChain, scopes: cfg.staStyleChainScopes,
        spread: cfg.staStyleChainSpread, level: 1
    })
    for(const lv of levels){
        const r = resolveStaStyleList(lv, seen)
        entries.push(...r.entries)
        //显式 'default' = 级联截断符（2026-12-08）：更低级不再拼接，内置 default 兜底
        if(r.cut)
            break
    }
    return entries
}

/** 点的级联样式（已接线）：点级绘制（drawPoint）与点级 meta 的入口 */
export function resolveStaStyleCascadeForPoint(pt: ControlPoint, prepend?: ResolvedStaStyleEntry[]): StationStyle {
    return wireStaStyleEntries(cascadeEntriesForPoint(pt, prepend))
}

/** §4.3 优先级元组比较（降序：大者优先）：级别 → staStylePriority → 链内位置 → 成员顺序 */
function compareEntryTuples(a: ResolvedStaStyleEntry, b: ResolvedStaStyleEntry): number {
    if(a.level !== b.level)
        return b.level - a.level
    if(a.priority !== b.priority)
        return b.priority - a.priority
    if(a.position !== b.position)
        return a.position - b.position
    return a.memberOrder - b.memberOrder
}

/**
 * 团/链接的合并链条目（§4.3/§4.5）：全体成员级联中 scope 允许 'cluster' 的条目
 * 按优先级元组降序合并、去重；prepend（传染前置）内部同样按元组排序并绝对排最前。
 * 链首即"获得整个团/链接"的样式；其余候选仍按 defer 语义承接空槽（D1 合并链）。
 * entriesOf：成员基础级联条目的提供者（缺省 = 纯函数直算；cascadeRuntime 传入
 * memo 化提供者复用点级缓存，2026-11-10 批次 B）
 */
export type StaStyleEntriesProvider = (pt: ControlPoint) => ResolvedStaStyleEntry[]
export function mergeUnitEntries(members: { pt: ControlPoint, order: number }[], prepend?: ResolvedStaStyleEntry[],
    entriesOf: StaStyleEntriesProvider = cascadeEntriesForPoint): ResolvedStaStyleEntry[] {
    const seen = new Set<string>()
    const merged: ResolvedStaStyleEntry[] = []
    const push = (e: ResolvedStaStyleEntry) => {
        if(seen.has(e.dedupKey))
            return
        seen.add(e.dedupKey)
        merged.push(e)
    }
    const sortedPrepend = [...(prepend ?? [])].sort(compareEntryTuples)
    sortedPrepend.forEach(push)
    const candidates: ResolvedStaStyleEntry[] = []
    for(const { pt, order } of members){
        for(const e of entriesOf(pt)){
            if(!e.scopeAllowsCluster)
                continue
            candidates.push({ ...e, memberOrder: order })
        }
    }
    candidates.sort(compareEntryTuples)
    candidates.forEach(push)
    return merged
}

/** 团的合并链样式（已接线）：drawCluster 的入口（memberPts = 团成员，collect 稳定序） */
export function resolveStaStyleForCluster(memberPts: ControlPoint[], prepend?: ResolvedStaStyleEntry[]): StationStyle {
    return wireStaStyleEntries(mergeUnitEntries(
        memberPts.map((pt, i) => ({ pt, order: i })), prepend))
}

/** 链接的合并链样式（已接线，§4.5 D6 双端点合并）：drawLink 的入口；
 *  endPts 顺序 = endIds 顺序（末位 tiebreak），缺端跳过 */
export function resolveStaStyleForLink(endPts: [ControlPoint | undefined, ControlPoint | undefined], prepend?: ResolvedStaStyleEntry[]): StationStyle {
    const members: { pt: ControlPoint, order: number }[] = []
    endPts.forEach((pt, i) => { if(pt) members.push({ pt, order: i }) })
    return wireStaStyleEntries(mergeUnitEntries(members, prepend))
}

/** 传染洪泛的输入（§4.4）：clusters = 团级渲染单元全集（真实团 + 伪集群 +
 *  链接团）；links = 点连接全集（含 dot；dot 不参与洪泛跨越，D4） */
export interface StaSpreadInput {
    clusters: ControlPoint[][]
    links: { pts: [number, number], type: ControlPointLinkType }[]
}
export interface StaSpreadResult {
    /** 与输入 clusters 对齐：每个团的前置条目（强传染；空数组 = 无） */
    clusterPrepends: ResolvedStaStyleEntry[][]
    /** 与输入 links 对齐：每条链接的前置条目（强传染；dot/dotCover 恒空） */
    linkPrepends: ResolvedStaStyleEntry[][]
    /** 点 id → 前置条目（弱 = 本团获胜者；强 = 连通分量全部获胜者） */
    pointPrepends: Map<number, ResolvedStaStyleEntry[]>
}

const isFloodLink = (t: ControlPointLinkType) =>
    t !== ControlPointLinkType.dot && t !== ControlPointLinkType.dotCover

/**
 * 传染洪泛（§4.4）：逐团求合并链链首（静态获胜者），spread≠'off' 的获胜者
 * 前置进其管辖域——弱（cluster）= 本团全部成员点；强（link）= 非 dot 点连接
 * 连通的整个"团-链接连通分量"（全部成员点 + 全部团 + 全部非 dot 链接）。
 * 前置条目连同其 scope 包装（D5：scope 关闭的类别照常顺延）；
 * 多个获胜者碰撞时按 §4.3 优先级元组逐单元分胜负（memberOrder = 来源团顺序，D3）
 */
export function computeStaStyleSpread(input: StaSpreadInput,
    entriesOf: StaStyleEntriesProvider = cascadeEntriesForPoint): StaSpreadResult {
    const { clusters, links } = input
    const clusterPrepends: ResolvedStaStyleEntry[][] = clusters.map(() => [])
    const linkPrepends: ResolvedStaStyleEntry[][] = links.map(() => [])
    const pointPrepends = new Map<number, ResolvedStaStyleEntry[]>()
    //逐团合并链与获胜者（静态链首；spread='off' 不产生传染）
    const winners = clusters.map(members => {
        const head = mergeUnitEntries(members.map((pt, i) => ({ pt, order: i })), undefined, entriesOf)[0]
        return head && head.spread !== 'off' ? head : undefined
    })
    if(winners.every(w => !w))
        return { clusterPrepends, linkPrepends, pointPrepends }
    //连通分量（点 = 节点；团内 clique + 非 dot 链接为边）：并查集
    const parent = new Map<number, number>()
    const find = (x: number): number => {
        const p = parent.get(x)
        if(p === undefined || p === x)
            return x
        const r = find(p)
        parent.set(x, r)
        return r
    }
    const union = (a: number, b: number) => {
        const ra = find(a), rb = find(b)
        if(ra !== rb)
            parent.set(ra, rb)
    }
    const allPtIds = new Set<number>()
    clusters.forEach(members => {
        members.forEach(pt => allPtIds.add(pt.id))
        for(let i = 1; i < members.length; i++)
            union(members[0].id, members[i].id)
    })
    links.forEach(l => {
        if(!isFloodLink(l.type))
            return
        allPtIds.add(l.pts[0])
        allPtIds.add(l.pts[1])
        union(l.pts[0], l.pts[1])
    })
    //逐获胜者前置进管辖域
    clusters.forEach((members, i) => {
        const w = winners[i]
        if(!w || members.length === 0)
            return
        const entry: ResolvedStaStyleEntry = { ...w, memberOrder: i }
        const addToPoint = (id: number) => {
            const arr = pointPrepends.get(id)
            if(arr)
                arr.push(entry)
            else
                pointPrepends.set(id, [entry])
        }
        if(w.spread === 'cluster'){
            members.forEach(pt => addToPoint(pt.id))
            return
        }
        //spread === 'link'：连通分量全体
        const root = find(members[0].id)
        for(const id of allPtIds)
            if(find(id) === root)
                addToPoint(id)
        clusters.forEach((m2, j) => {
            if(m2.length > 0 && find(m2[0].id) === root)
                clusterPrepends[j].push(entry)
        })
        links.forEach((l, k) => {
            if(isFloodLink(l.type) && find(l.pts[0]) === root)
                linkPrepends[k].push(entry)
        })
    })
    //前置列表排序（碰撞规则 D3）+ 去重（dedupKey：同 key 不同 scope 视为不同条目）
    const finalize = (arr: ResolvedStaStyleEntry[]): ResolvedStaStyleEntry[] => {
        arr.sort(compareEntryTuples)
        const seen = new Set<string>()
        return arr.filter(e => {
            if(seen.has(e.dedupKey))
                return false
            seen.add(e.dedupKey)
            return true
        })
    }
    clusterPrepends.forEach((arr, j) => { clusterPrepends[j] = finalize(arr) })
    linkPrepends.forEach((arr, k) => { linkPrepends[k] = finalize(arr) })
    pointPrepends.forEach((arr, id) => { pointPrepends.set(id, finalize(arr)) })
    return { clusterPrepends, linkPrepends, pointPrepends }
}
