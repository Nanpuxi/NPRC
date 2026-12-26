// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint, ControlPointLink, ControlPointLinkType, ControlPointSta } from "aarc-core/models/save"
import { toRaw } from "vue"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore"
import { usePointLinkStore } from "aarc-core/models/stores/pointLinkStore"
import { ResolvedStaStyleEntry, rewireStaStyleEntries, staStyleChainObjectOf } from "./chain"
import { cascadeEntriesForPoint, computeStaStyleSpread, mergeUnitEntries } from "./cascade"
import { getStaStyleChainOwnersMemo } from "./owner"
import { defaultLineGroupOf } from "./defaultGroup"
import { getStaStyle, staStyleRegistryVersion } from "./registry"
import { defaultStaStyle } from "./defaultStaStyle"
import { SandboxedStaStyle } from "./sandboxHost"
import { collectPointInfo } from "./collect"
import { StaMeta, StationStyle } from "./types"

/**
 * 级联运行时（2026-11-10 批次 B，docs/diy-sta-style/leveled-chains.md §5/§6）：
 * cascade.ts 的纯函数决议 + 本模块的 memo/失效层 = 各 worker 的逐单元入口。
 *
 * 缓存层级与失效规则（§6）：
 * - **点级基础条目 memo**（ptEntries）：键 = 点 id；每次取用重新收集"各级字段
 *   引用元组"（点/归属线/归属组的链、scopes、spread、priority + 全局链三字段 +
 *   注册表版本）逐位比对，引用全部相同才命中——字段以"换引用"方式修改即失效；
 *   数组长度一并入元组，原位 push/pop 亦可检出。对象原位改值（scopes[k]=x 不换
 *   引用）按 §6 约定由编辑面板换引用或经 clearStaCascadeMemo 清缓存（undo/协作
 *   通道已挂接 resetterStore）。
 * - **传染洪泛 memo**（spreadCache）：两级失效——
 *   1. cheap 校验（点级绘制路径 getStaStyleForPoint 用，O(1) 引用比对）：
 *      渲染单元集/链接/全局链三字段引用 + 注册表版本。命中即整包复用；
 *   2. 主动校验（团/链接 worker 每帧通道 getStaStyleSpread 用）：cheap 之上再
 *      逐个比对"洪泛输入点"（团成员 + 链接端点）的条目数组身份——成员链字段
 *      变化经其点级 memo 重算产生新数组而失配，触发洪泛重算。
 *   推论：成员字段变化对团/链接当帧生效（worker 主动校验），对被传染点的
 *   点级绘制最坏滞后到 worker 通道跑过（同帧内逐 pass，至多一帧）。
 * - **链对象 memo**（chainObjCache，WeakMap）：StaStyleChain 包装按条目数组
 *   身份缓存，接线（deferTarget/next 重写）每次取用前刷新——接线本就是易失的。
 * - **帧级全局签名短路**（frame gate，§6 预留优化，2026-11-10 实测后启用）：
 *   mainCvsDispatcher 每帧入口调 prepareStaCascadeFrame()，对存档全部级联输入
 *   （点/线/组链四字段、线路成员与归属字段、全局链、链接、集群成员、注册表
 *   版本）做 O(n) 双哈希；与上一帧一致则"开门"——本帧内点级/洪泛/单元集
 *   memo 免逐点校验直接命中（点级快速通道仍逐点比对本点与全局链字段的
 *   响应式引用，保持 Vue 依赖跟踪与面板新鲜度）。门在帧末（宏任务结尾）
 *   自动关闭；帧外取用（编辑面板等）走完整校验路径，行为与无门一致。
 *
 * 渲染单元集（units）= 真实团 + 非 dot 链接端点伪集群（body 组）+ 链接团
 * （link 组），与 clusterCvsWorker 多边形构建同源同序——团前置与团多边形
 * 按数组位置对齐。
 */

// ================= 帧级全局签名短路（frame gate） =================

/** 对象 → 稳定数值 id（raw 身份；签名哈希用，避免响应式代理读开销） */
const rawIds = new WeakMap<object, number>()
let rawIdNext = 1
function rawId(o: unknown): number {
    if(!o || typeof o !== 'object')
        return 0
    const raw = toRaw(o)
    let id = rawIds.get(raw)
    if(!id){
        id = rawIdNext++
        rawIds.set(raw, id)
    }
    return id
}

export interface FrameSig {
    h1: number
    h2: number
    /** 点/线/组/链接数量与注册表版本（哈希外的直比字段） */
    pts: number
    lines: number
    groups: number
    links: number
    reg: number
}

/** 帧签名字段相等 ⟺ 全图级联输入未变（units/spread 按签名缓存的命中判定，
 *  比"门开（仅与上一帧相等）"更强：A→B→A 序列的第三帧门不开而内容同 A） */
function frameSigEqual(a: FrameSig, b: FrameSig): boolean {
    return a.h1 === b.h1 && a.h2 === b.h2
        && a.pts === b.pts && a.lines === b.lines && a.groups === b.groups
        && a.links === b.links && a.reg === b.reg
}
let frameSig: FrameSig | undefined
let gateOpen = false
let gateCloseScheduled = false

function feedNum(h: number, v: number): number {
    return (Math.imul(h, 31) + v) | 0
}

/** 遍历存档全部级联输入计算双哈希（raw 遍历，普通属性读，无代理开销）。
 *  覆盖：点（身份 + 链四字段 + staStyleParams 引用）、线（身份 + 归属/priority +
 *  链四字段 + staStyleParams 引用 + 成员逐 id）、组（身份 + priority + 链四字段 +
 *  staStyleParams 引用）、默认分组（链四字段 + 优先级 + staStyleParams 引用）、
 *  全局链四字段、链接（身份 + 类型 + 端点 id + 端点 sta——伪集群纳入规则的输入）、
 *  集群（成员逐 id）、注册表版本。不覆盖 save 本体身份：整体替换而内容未变
 *  （编辑操作的不可变更新风格）不应关门——上述逐字段输入已穷尽级联相关数据。
 *  字段相等 ⟹ 级联输入全同，下游（units/spread）的按签名缓存以此为键。
 */
function computeFrameSig(): FrameSig {
    const saveStore = useSaveStore()
    const cfg = useConfigStore().config
    const save = saveStore.save ? toRaw(saveStore.save) : undefined
    const clusters = useStaClusterStore().getStaClusters()
    const links = save?.pointLinks
    let h1 = 0x1234567
    let h2 = 0x7654321
    const feed = (v: number) => {
        h1 = feedNum(h1, v)
        h2 = feedNum(h2, v ^ 0x9e3779b9)
    }
    //注：不 feed save 本体身份——编辑操作的整体替换（saveStore.save = {...}）内容
    //未变时不应使门关闭；级联相关输入已逐字段覆盖（点/线/组/链接/团成员/配置链/
    //注册表），同签名 ⟹ 级联输入全同（2026-11 性能：浏览器编辑帧误关门使全部级联
    //memo 退回报 O(n) 完整校验，集群"决议"步每趟 ~80ms）
    for(const pt of save?.points ?? []){
        feed(rawId(pt))
        feed(rawId(pt.staStyleChain))
        feed(pt.staStyleChain?.length ?? -1)
        feed(rawId(pt.staStyleChainScopes))
        feed(rawId(pt.staStyleChainSpread))
        //staStyleParams 引用（mergeLeveledStaStyleParams/录制指纹的输入，
        //2026-11 性能：clusterCvsWorker 参数指纹段以本签名为缓存键）
        feed(rawId(pt.staStyleParams))
    }
    for(const l of save?.lines ?? []){
        feed(rawId(l))
        feed(l.parent ?? 0)
        feed(l.group ?? 0)
        feed(l.staStylePriority ?? 0)
        feed(rawId(l.staStyleChain))
        feed(l.staStyleChain?.length ?? -1)
        feed(rawId(l.staStyleChainScopes))
        feed(rawId(l.staStyleChainSpread))
        feed(rawId(l.staStyleParams))
        feed(rawId(l.pts))
        feed(l.pts?.length ?? -1)
        for(const id of l.pts ?? [])
            feed(id)
    }
    for(const g of save?.lineGroups ?? []){
        feed(rawId(g))
        feed(g.staStylePriority ?? 0)
        feed(rawId(g.staStyleChain))
        feed(g.staStyleChain?.length ?? -1)
        feed(rawId(g.staStyleChainScopes))
        feed(rawId(g.staStyleChainSpread))
        feed(rawId(g.staStyleParams))
    }
    //默认分组（组级竞争的殿后候选）：链四字段 + 优先级，与真实组同口径
    const defG = defaultLineGroupOf(cfg.lineGroupDefault)
    if(defG){
        feed(defG.staStylePriority ?? 0)
        feed(rawId(defG.staStyleChain))
        feed(defG.staStyleChain?.length ?? -1)
        feed(rawId(defG.staStyleChainScopes))
        feed(rawId(defG.staStyleChainSpread))
        feed(rawId(defG.staStyleParams))
    }
    feed(rawId(cfg.staStyleChain))
    feed(cfg.staStyleChain?.length ?? -1)
    feed(rawId(cfg.staStyleChainScopes))
    feed(rawId(cfg.staStyleChainSpread))
    for(const l of links ?? []){
        feed(rawId(l))
        feed(l.type)
        feed(l.pts[0])
        feed(l.pts[1])
        if(l.type !== ControlPointLinkType.dot){
            //伪集群纳入规则读 pt.sta（见 getStaCascadeUnits）
            feed(saveStore.getPtById(l.pts[0])?.sta ?? -1)
            feed(saveStore.getPtById(l.pts[1])?.sta ?? -1)
        }
    }
    for(const c of clusters ?? []){
        feed(c.length)
        for(const pt of c)
            feed(pt.id)
    }
    const reg = staStyleRegistryVersion()
    feed(reg)
    return {
        h1, h2,
        pts: save?.points?.length ?? -1,
        lines: save?.lines?.length ?? -1,
        groups: save?.lineGroups?.length ?? -1,
        links: links?.length ?? -1,
        reg
    }
}

/**
 * 帧入口准备（mainCvsDispatcher.renderMainCvs 每帧调用一次）：全局签名与
 * 上一帧一致 → 开门，本帧内全部级联 memo 免逐点校验直接命中；不一致 →
 * 关门（各取用点走完整引用校验并按需重算）。门在宏任务结尾自动关闭——
 * 帧外（编辑面板等响应式场景）永远走完整校验，保证依赖跟踪与新鲜度
 */
export function prepareStaCascadeFrame(): void {
    const sig = computeFrameSig()
    gateOpen = !!frameSig && frameSigEqual(frameSig, sig)
    frameSig = sig
    if(gateOpen && !gateCloseScheduled){
        gateCloseScheduled = true
        setTimeout(() => {
            gateOpen = false
            gateCloseScheduled = false
        }, 0)
    }
}

/**
 * 当前帧签名（prepareStaCascadeFrame 每帧重算；渲染路径上 workers 的调用
 * 都在其后，故取用点拿到的总是本帧值）。字段相等 ⟺ 全图级联输入（含
 * staStyleParams 引用）自上一帧未变——下游（clusterCvsWorker 录制指纹）以
 * 此为缓存键，免每帧 O(n) 重证。帧外未经 prepare 时返回上一帧值，仅渲染
 * 路径可信此约定（与 frame gate 的信任边界同口径）。
 */
export function getStaCascadeFrameSig(): FrameSig | undefined {
    return frameSig
}

// ================= 渲染单元集（units） =================

export interface StaCascadeUnits {
    /** 真实团 + 伪集群（clustersToPolys 常规分支） */
    body: ControlPoint[][]
    /** 链接团（clustersToPolys 的 asIs 分支） */
    link: ControlPoint[][]
    /** = [...body, ...link]：传染洪泛与团前置的对齐顺序 */
    all: ControlPoint[][]
}

interface UnitsCache {
    clustersRef: ControlPoint[][] | undefined
    linksRef: ControlPointLink[] | undefined
    linksLen: number
    /** 非 dot 链接端点的 sta 签名（伪集群纳入规则读 pt.sta，原位变化须检出；
     *  仅在主动校验通道比对，点级 cheap 路径不付 O(链接) 签名成本） */
    endpointStaSig: string
    units: StaCascadeUnits
}
let unitsCache: UnitsCache | undefined

function computeEndpointStaSig(links: ControlPointLink[] | undefined): string {
    if(!links || links.length === 0)
        return ''
    const saveStore = useSaveStore()
    const parts: string[] = []
    for(const l of links){
        if(l.type === ControlPointLinkType.dot)
            continue
        parts.push(String(saveStore.getPtById(l.pts[0])?.sta ?? -1))
        parts.push(String(saveStore.getPtById(l.pts[1])?.sta ?? -1))
    }
    return parts.join(',')
}

/** 团级渲染单元全集（memo，cheap 校验 = 引用比对）：与 clusterCvsWorker
 *  多边形构建同源同序；端点 sta 签名由主动校验通道比对（见下） */
let unitsFrameCache: { sig: FrameSig, units: StaCascadeUnits } | undefined

export function getStaCascadeUnits(): StaCascadeUnits {
    if(gateOpen && unitsCache)
        return unitsCache.units
    //按帧签名缓存（2026-11 性能）：units 是帧签名覆盖输入的函数（团成员/链接端点
    //与 sta/伪集群规则），字段相等 ⟹ 内容全同——编辑帧的团数组身份churn
    //（updateClustersBecauseOf 重建数组）不再造成全量重算。渲染路径外 frameSig
    // 为上帧值，保守不缓存（信任边界与 frame gate 同口径）。
    if(unitsFrameCache && frameSig && frameSigEqual(unitsFrameCache.sig, frameSig))
        return unitsFrameCache.units
    const saveStore = useSaveStore()
    const clusters = useStaClusterStore().getStaClusters() ?? undefined
    const links = saveStore.save?.pointLinks
    const linksLen = links?.length ?? 0
    if(unitsCache
        && unitsCache.clustersRef === clusters
        && unitsCache.linksRef === links
        && unitsCache.linksLen === linksLen)
        return unitsCache.units
    const body: ControlPoint[][] = [...(clusters ?? [])]
    //伪集群：“点连接”的两端，若不属于集群，需要被涂成集群的样式
    //但需要排除类型为“dot”的点连接，dot连接需要保持原色，而dotCover需要涂色
    const fakeClusters = usePointLinkStore().getLinkLinkedPts('excludeDot')
    for(const fakeCluster of fakeClusters){
        const pt = saveStore.getPtById(fakeCluster)
        if(!pt || pt.sta !== ControlPointSta.sta)
            continue
        if(body.some(c => c.some(x => x.id === fakeCluster)))
            continue
        body.push([pt])
    }
    const link = usePointLinkStore().getClusterLinksPts()
    const units: StaCascadeUnits = { body, link, all: [...body, ...link] }
    unitsCache = {
        clustersRef: clusters, linksRef: links, linksLen,
        endpointStaSig: computeEndpointStaSig(links), units
    }
    if(frameSig)
        unitsFrameCache = { sig: frameSig, units }
    return units
}

/** 主动校验（worker 每帧通道 getStaStyleSpread 用）：端点 sta 签名比对，
 *  失配则强制单元集重算（伪集群成员随 sta 切换变化）；命中零成本 */
function refreshUnitsActive(): StaCascadeUnits {
    if(unitsCache){
        const links = useSaveStore().save?.pointLinks
        if(computeEndpointStaSig(links) !== unitsCache.endpointStaSig)
            unitsCache = undefined
    }
    return getStaCascadeUnits()
}

interface PtEntriesCacheEntry {
    refs: unknown[]
    /** 帧门快速通道比对元组：本点四字段 + 全局链四字段（响应式引用直读） */
    fast: unknown[]
    entries: ResolvedStaStyleEntry[]
}
const ptEntries = new Map<number, PtEntriesCacheEntry>()

/** 点级决议的输入引用元组：任一引用变化即重算（owner 查询走 owner.ts 的
 *  逐点签名 memo——归属随线路成员/链字段/优先级变化自动跟踪，见 owner.ts） */
function pointRefs(pt: ControlPoint): unknown[] {
    const cfg = useConfigStore().config
    const owners = getStaStyleChainOwnersMemo(pt.id)
    const line = owners.chainLine
    const group = owners.chainGroup
    return [
        pt.staStyleChain ?? 0, pt.staStyleChain?.length ?? -1,
        pt.staStyleChainScopes ?? 0, pt.staStyleChainSpread ?? 0,
        line ?? 0, line?.staStyleChain ?? 0, line?.staStyleChain?.length ?? -1,
        line?.staStyleChainScopes ?? 0, line?.staStyleChainSpread ?? 0, line?.staStylePriority ?? 0,
        group ?? 0, group?.staStyleChain ?? 0, group?.staStyleChain?.length ?? -1,
        group?.staStyleChainScopes ?? 0, group?.staStyleChainSpread ?? 0, group?.staStylePriority ?? 0,
        cfg.staStyleChain ?? 0, cfg.staStyleChain?.length ?? -1,
        cfg.staStyleChainScopes ?? 0, cfg.staStyleChainSpread ?? 0,
        staStyleRegistryVersion()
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

/** 快速通道比对元组（与 pointRefs 的点/全局段一致；帧门已覆盖线/组/集群段） */
function pointFastRefs(pt: ControlPoint): unknown[] {
    const cfg = useConfigStore().config
    return [
        pt.staStyleChain ?? 0, pt.staStyleChain?.length ?? -1,
        pt.staStyleChainScopes ?? 0, pt.staStyleChainSpread ?? 0,
        cfg.staStyleChain ?? 0, cfg.staStyleChain?.length ?? -1,
        cfg.staStyleChainScopes ?? 0, cfg.staStyleChainSpread ?? 0
    ]
}

/** 点级基础级联条目（memo，不含传染前置）：点链 → owner 线链 → owner 组链 → 全局链 */
export function getStaStyleEntriesForPoint(pt: ControlPoint): ResolvedStaStyleEntry[] {
    const hit = ptEntries.get(pt.id)
    if(hit && gateOpen){
        //帧门开启：线/组/全局链之外的全部输入已被帧签名覆盖，逐点只比对
        //本点与全局链字段（响应式直读，保持 Vue 依赖跟踪）
        if(refsEqual(hit.fast, pointFastRefs(pt)))
            return hit.entries
    }
    const refs = pointRefs(pt)
    if(hit && refsEqual(hit.refs, refs))
        return hit.entries
    const entries = cascadeEntriesForPoint(pt)
    ptEntries.set(pt.id, { refs, fast: pointFastRefs(pt), entries })
    return entries
}

/** 传染洪泛的运行时产物：纯洪泛（各级 prepend）+ 逐团/逐链接的最终合并条目 */
export interface StaSpreadRuntimeResult {
    /** 与 units.all 对齐：每个团的最终合并条目（含强传染前置），已按 §4.3 排序去重 */
    clusterEntries: ResolvedStaStyleEntry[][]
    /** 与 save.pointLinks 对齐：每条链接的最终合并条目（含强传染前置，§4.5） */
    linkEntries: ResolvedStaStyleEntry[][]
    /** 点 id → 传染前置条目（弱 = 本团获胜者；强 = 连通分量全部获胜者） */
    pointPrepends: Map<number, ResolvedStaStyleEntry[]>
}

interface SpreadCache {
    /** cheap 校验字段：渲染单元集/链接/全局链三字段引用 + 注册表版本 */
    unitsRef: StaCascadeUnits
    linksRef: ControlPointLink[] | undefined
    linksLen: number
    cfgChain: unknown
    cfgChainLen: number
    cfgScopes: unknown
    cfgSpread: unknown
    regVersion: number
    /** 主动校验字段：洪泛输入点（团成员 + 链接端点）的条目数组身份 */
    memberEntries: Map<number, ResolvedStaStyleEntry[]>
    result: StaSpreadRuntimeResult
}
let spreadCache: SpreadCache | undefined

/** cheap 校验（O(1) 引用比对；unit 集 cheap 校验不含端点 sta 签名——
 *  签名比对在 getStaStyleSpread 的主动校验通道进行） */
function spreadCheapValid(c: SpreadCache): boolean {
    const cfg = useConfigStore().config
    const links = useSaveStore().save?.pointLinks
    return c.unitsRef === getStaCascadeUnits()
        && c.linksRef === links
        && c.linksLen === (links?.length ?? 0)
        && c.cfgChain === (cfg.staStyleChain ?? 0)
        && c.cfgChainLen === (cfg.staStyleChain?.length ?? -1)
        && c.cfgScopes === (cfg.staStyleChainScopes ?? 0)
        && c.cfgSpread === (cfg.staStyleChainSpread ?? 0)
        && c.regVersion === staStyleRegistryVersion()
}

/** 主动校验：洪泛输入点的条目数组身份比对（成员链字段变化经点级 memo
 *  重算产生新数组而失配）；顺带用点级 memo 刷新各输入点的条目 */
function spreadMembersValid(c: SpreadCache): boolean {
    const saveStore = useSaveStore()
    for(const [id, entries] of c.memberEntries){
        const pt = saveStore.getPtById(id)
        if(!pt)
            return false
        if(getStaStyleEntriesForPoint(pt) !== entries)
            return false
    }
    return true
}

function computeSpread(): SpreadCache {
    const saveStore = useSaveStore()
    const cfg = useConfigStore().config
    const units = getStaCascadeUnits()
    const links = saveStore.save?.pointLinks
    const linksLen = links?.length ?? 0
    const memberEntries = new Map<number, ResolvedStaStyleEntry[]>()
    //memo 化 provider：洪泛与合并复用点级缓存（重算只发生在引用变化时），
    //并记录输入点条目身份供主动校验
    const provider = (pt: ControlPoint) => {
        const entries = getStaStyleEntriesForPoint(pt)
        memberEntries.set(pt.id, entries)
        return entries
    }
    let result: StaSpreadRuntimeResult
    if(units.all.length === 0 && linksLen === 0){
        //无团无链接：无传染源，跳过洪泛与合并
        result = { clusterEntries: [], linkEntries: [], pointPrepends: new Map() }
    }
    else{
        const flood = computeStaStyleSpread({ clusters: units.all, links: links ?? [] }, provider)
        const clusterEntries = units.all.map((members, i) =>
            mergeUnitEntries(members.map((pt, order) => ({ pt, order })), flood.clusterPrepends[i], provider))
        const linkEntries = (links ?? []).map((l, k) => {
            const members: { pt: ControlPoint, order: number }[] = []
            l.pts.forEach((id, order) => {
                const pt = saveStore.getPtById(id)
                if(pt)
                    members.push({ pt, order })
            })
            return mergeUnitEntries(members, flood.linkPrepends[k], provider)
        })
        result = { clusterEntries, linkEntries, pointPrepends: flood.pointPrepends }
    }
    spreadCache = {
        unitsRef: units, linksRef: links, linksLen,
        cfgChain: cfg.staStyleChain ?? 0, cfgChainLen: cfg.staStyleChain?.length ?? -1,
        cfgScopes: cfg.staStyleChainScopes ?? 0, cfgSpread: cfg.staStyleChainSpread ?? 0,
        regVersion: staStyleRegistryVersion(),
        memberEntries,
        result
    }
    return spreadCache
}

/**
 * 传染洪泛 + 逐团/逐链接最终合并条目（memo）。
 * 本入口做**主动校验**（成员条目身份逐个比对）：团/链接 worker 的每帧通道
 * 用它，成员链字段变化当帧检出并重录；点级绘制走 getStaStyleForPoint
 * 内部的 cheap 校验路径（O(1)），不为每个点支付成员扫描
 */
let spreadFrameCache: { sig: FrameSig, result: StaSpreadRuntimeResult } | undefined

export function getStaStyleSpread(): StaSpreadRuntimeResult {
    if(gateOpen && spreadCache)
        return spreadCache.result
    refreshUnitsActive()
    //按帧签名缓存（2026-11 性能）：spread 是帧签名覆盖输入的函数（units/链接/
    //点级条目/全局链/参数/注册表），字段相等 ⟹ 结果全同。集群/链接 worker 每帧
    //多次调用（renderClusters 每趟一次），编辑帧门被合法关闭时免重复 O(n) 主动校验
    //（实测每趟 ~80ms）。命中条件叠加 spreadCheapValid（O(1) 引用比对）：帧外
    //（未经 prepare）的链字段变化仍走既有校验路径，不信任上帧签名。
    if(spreadFrameCache && frameSig && spreadCache && spreadCheapValid(spreadCache)
        && frameSigEqual(spreadFrameCache.sig, frameSig))
        return spreadFrameCache.result
    if(spreadCache && spreadCheapValid(spreadCache) && spreadMembersValid(spreadCache)){
        if(frameSig)
            spreadFrameCache = { sig: frameSig, result: spreadCache.result }
        return spreadCache.result
    }
    const result = computeSpread().result
    if(frameSig)
        spreadFrameCache = { sig: frameSig, result }
    return result
}

/** cheap 校验路径：点级绘制/meta 用（prepend 最坏滞后到 worker 通道跑过） */
function getSpreadCheap(): StaSpreadRuntimeResult {
    if(gateOpen && spreadCache)
        return spreadCache.result
    if(spreadCache && spreadCheapValid(spreadCache))
        return spreadCache.result
    return computeSpread().result
}

/** 链对象缓存：StaStyleChain 包装按条目数组身份复用（接线每次刷新） */
const chainObjCache = new WeakMap<ResolvedStaStyleEntry[], StationStyle>()

/** 条目列表 → 已接线的统一入口：链对象按身份缓存，接线每次刷新（廉价属性写） */
export function wiredStaStyleChain(entries: ResolvedStaStyleEntry[]): StationStyle {
    let obj = chainObjCache.get(entries)
    if(!obj){
        obj = staStyleChainObjectOf(entries)
        chainObjCache.set(entries, obj)
    }
    rewireStaStyleEntries(entries)
    return obj
}

/** 指纹用条目元数据（批次 B，§5）：key + spread + scopeAllowsCluster——任一级
 *  链的 scopes/spread 变化会改变合并链组成或条目的 cluster 候选资格，
 *  经此进入团/链接外层录制指纹（变化即整体重录，与 staStyleChainScopes 同策略） */
export function staCascadeEntriesMeta(entries: ResolvedStaStyleEntry[]): [string, string, boolean][] {
    return entries.map(e => [e.key, e.spread, e.scopeAllowsCluster])
}

/** 传染前置与基础条目的合并（同 cascadeEntriesForPoint 的 prepend 语义：
 *  前置绝对排最前，跨段按 dedupKey 去重——同 key 不同 scope 视为不同条目） */
function combineWithPrepend(base: ResolvedStaStyleEntry[], prepend: ResolvedStaStyleEntry[] | undefined): ResolvedStaStyleEntry[] {
    if(!prepend || prepend.length === 0)
        return base
    const seen = new Set(prepend.map(e => e.dedupKey))
    return [...prepend, ...base.filter(e => !seen.has(e.dedupKey))]
}

interface PtCombinedCacheEntry {
    base: ResolvedStaStyleEntry[]
    prepend: ResolvedStaStyleEntry[] | undefined
    combined: ResolvedStaStyleEntry[]
}
const ptCombined = new Map<number, PtCombinedCacheEntry>()

/** 点级级联样式（已接线，含传染前置）：drawPoint 与点级 meta 的逐点入口 */
export function getStaStyleForPoint(pt: ControlPoint): StationStyle {
    const base = getStaStyleEntriesForPoint(pt)
    const prepend = getSpreadCheap().pointPrepends.get(pt.id)
    const hit = ptCombined.get(pt.id)
    if(hit && hit.base === base && hit.prepend === prepend)
        return wiredStaStyleChain(hit.combined)
    const combined = combineWithPrepend(base, prepend)
    ptCombined.set(pt.id, { base, prepend, combined })
    return wiredStaStyleChain(combined)
}

/**
 * 点级样式 meta 统一查询（2026-10-31；2026-11-10 批次 B 起改问该点级联）：
 * default 恒空 meta（短路，不逐点收集 info）；自定义样式（含沙箱样式）按点级
 * info 询问 meta——与点级绘制的收集口径一致，沙箱样式 meta 未到达时回 {}
 * （不抑制），随录制到达后 recVersion 触发重绘生效。
 * staNameCvsWorker 一次取用 noStaName/noLeader 两个标志，避免同点重复 collect+查询
 */
export function getStaPtStyleMeta(pt: ControlPoint): StaMeta {
    const style = getStaStyleForPoint(pt)
    if(style === defaultStaStyle)
        return {}
    return style.meta(collectPointInfo(pt))
}

/**
 * 点级站名是否被当前生效样式抑制（meta.noStaName）。
 * 抑制语义（2026-10-26 修订）：导出时不渲染；编辑器内以低不透明度渲染（见
 * staNameCvsWorker 的 suppressedNameAlpha），站名仍可定位/拖动编辑。
 * staNameCvsWorker 渲染抑制与 ControlPointOptions 顶部提示共用本判定
 */
export function isStaNameSuppressedByStyle(pt: ControlPoint): boolean {
    return !!getStaPtStyleMeta(pt).noStaName
}

/**
 * 导出前排空用的沙箱样式全集（2026-11-10 批次 B，§5）：全局链 ∪ 存档内全部
 * 点/线/组链 ∪ 默认分组链（config.lineGroupDefault）引用的沙箱样式并集
 * （注册表过滤、按 key 去重）——级联后任一级链上的沙箱样式都可能参与渲染，
 * 预热与等待须覆盖全集
 */
export function getAllLeveledSandboxedStaStyles(): SandboxedStaStyle[] {
    const ids = new Set<string>()
    const cfg = useConfigStore().config
    cfg.staStyleChain?.forEach(id => ids.add(id))
    const save = useSaveStore().save
    save?.points.forEach(p => p.staStyleChain?.forEach(id => ids.add(id)))
    save?.lines.forEach(l => l.staStyleChain?.forEach(id => ids.add(id)))
    save?.lineGroups?.forEach(g => g.staStyleChain?.forEach(id => ids.add(id)))
    cfg.lineGroupDefault?.staStyleChain?.forEach(id => ids.add(id))
    const out: SandboxedStaStyle[] = []
    for(const id of ids){
        const s = getStaStyle(id)
        if(s instanceof SandboxedStaStyle)
            out.push(s)
    }
    return out
}

/** 清空全部级联 memo（undo/协作/整档重置通道调用；下次取用全量重算） */
export function clearStaCascadeMemo(): void {
    ptEntries.clear()
    ptCombined.clear()
    spreadCache = undefined
    unitsCache = undefined
    spreadFrameCache = undefined
    unitsFrameCache = undefined
    gateOpen = false
    frameSig = undefined
}
