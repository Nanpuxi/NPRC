// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint, Line, LineGroup } from "aarc-core/models/save"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { defaultLineGroupOf } from "./defaultGroup"
import { StyleParamValues } from "../recordCanvas/params"

/**
 * 多粒度级联的归属判定（2026-11-09 批次 A 自 cascade.ts 抽出，
 * docs/diy-sta-style/leveled-chains.md §3/§4.2）：点 → 线路 → 线路组的
 * "代表所有者"查询。独立成模块是为了让 collect.ts（参数分层预合并）也能
 * 引用而不引入 collect → cascade → chain → collect 的循环依赖。
 */

type StaStyleChainOwner = {
    staStyleChain?: string[]
}
function hasChain(owner: StaStyleChainOwner | undefined): boolean {
    return !!owner?.staStyleChain?.length
}

type StaStyleParamsOwner = { staStyleParams?: Record<string, number | boolean | string> }
function hasParams(owner: StaStyleParamsOwner | undefined): boolean {
    return !!owner?.staStyleParams && Object.keys(owner.staStyleParams).length > 0
}

/** 同级候选的优先级竞争（§3 拍板：级别永远是主键，staStylePriority 只做
 *  同级 tiebreaker；并列/全缺省按候选顺序——调用方保证顺序稳定） */
function pickPriorityOwner<T extends { staStylePriority?: number }>(candidates: T[]): T | undefined {
    if(candidates.length === 0)
        return undefined
    let best = candidates[0]
    for(const c of candidates.slice(1))
        if((c.staStylePriority ?? 0) > (best.staStylePriority ?? 0))
            best = c
    return best
}

/** 点所属线路族的主线代表集合（族 = parent||id 去重，每族取无 parent 者，缺省首条；
 *  顺序 = saveStore.getLinesByPt = save.lines 顺序，稳定） */
function familyMainLines(ptId: number): Line[] {
    const byFamily = new Map<number, Line[]>()
    for(const l of useSaveStore().getLinesByPt(ptId)){
        const fam = l.parent ?? l.id
        const arr = byFamily.get(fam)
        if(arr)
            arr.push(l)
        else
            byFamily.set(fam, [l])
    }
    const mains: Line[] = []
    for(const arr of byFamily.values())
        mains.push(arr.find(l => !l.parent) ?? arr[0])
    return mains
}

/** 族主线代表集合的导出（级联预览的线路级候选列表用，见 cascadeDescribe） */
export function getStaStyleFamilyMainLines(ptId: number): Line[] {
    return familyMainLines(ptId)
}

/** 组级候选全集（不过滤）：点所属各线路的 group 去重、按 save.lineGroups 顺序；
 *  所属线路中存在未指派组的线路时，默认分组（Config.lineGroupDefault 的 LineGroup
 *  包装）殿后追加——与其他组同规则竞争（staStylePriority），并列时因排在真实组
 *  之后而落败；悬空 group（组不存在）不贡献候选 */
function candidateGroups(ptId: number): LineGroup[] {
    const saveStore = useSaveStore()
    const groups = saveStore.save?.lineGroups
    const gids = new Set<number>()
    let hasUngrouped = false
    for(const l of saveStore.getLinesByPt(ptId)){
        if(l.group !== undefined)
            gids.add(l.group)
        else
            hasUngrouped = true
    }
    const result = (groups ?? []).filter(g => gids.has(g.id))
    if(hasUngrouped){
        const def = defaultLineGroupOf(useConfigStore().config.lineGroupDefault)
        if(def)
            result.push(def)
    }
    return result
}

/** 线路级链归属（§4.2 优先级竞争）：设链的族主线中 staStylePriority 最大者；
 *  并列/全缺省按 lines 顺序（族内主线已是候选集） */
export function getStaStyleOwnerLine(ptId: number): Line | undefined {
    return pickPriorityOwner(familyMainLines(ptId).filter(hasChain))
}

/** 组级链归属（§4.2 优先级竞争）：设链的组中 staStylePriority 最大者；
 *  并列按 save.lineGroups 顺序 */
export function getStaStyleOwnerGroup(ptId: number): LineGroup | undefined {
    return pickPriorityOwner(candidateGroups(ptId).filter(hasChain))
}

/**
 * 归属查询的逐点 memo（2026-11-10 批次 B 性能，docs/diy-sta-style/leveled-chains.md §6）：
 * 归属决议（族主线归并 + 候选过滤 + 优先级竞争）在数千点存档的每帧逐点路径上
 * 是主要开销；此处按"归属输入签名"自校验缓存——签名 = 点所属线路数组引用/长度 +
 * 各线路的 parent/group/链引用/链长/priority/params/scopes 引用 + 组段快照引用
 * （saveStore.lineGroupsOwnerSig：全部组 + 默认分组包装的逐字段快照，经 Vue computed
 * 承担原位改值检出，见 saveStore；原逐点内联全组扫描在帧门关闭帧上约 65µs/点，
 * 2026-11 perfLab 延长场景优化）。任一字段以换引用或改值方式变化都会改变签名
 * 而触发重算（无需外部清缓存）；字典重建（saveDerived 重新计算）经数组引用变化检出。
 */
export interface OwnerCacheEntry {
    sig: unknown[]
    chainLine: Line | undefined
    chainGroup: LineGroup | undefined
    paramsLine: Line | undefined
    paramsGroup: LineGroup | undefined
}
const ownerCache = new Map<number, OwnerCacheEntry>()

/** 签名 = 点所属线路段（逐线路字段，内联）+ 组段快照引用（共享，O(1) 比对）。
 *  组段内容与签名口径以 saveStore.lineGroupsOwnerSig 为唯一事实来源 */
function ownerSigOf(lines: Line[], groupsSigValue: unknown[]): unknown[] {
    const sig: unknown[] = [lines, lines.length]
    for(const l of lines)
        sig.push(l, l.parent ?? 0, l.group ?? 0,
            l.staStyleChain ?? 0, l.staStyleChain?.length ?? -1, l.staStylePriority ?? 0,
            l.staStyleParams ?? 0, l.staStyleChainScopes ?? 0)
    sig.push(groupsSigValue)
    return sig
}

function sigEqual(a: unknown[], b: unknown[]): boolean {
    if(a.length !== b.length)
        return false
    for(let i = 0; i < a.length; i++)
        if(a[i] !== b[i])
            return false
    return true
}

function ownerCacheEntryOf(ptId: number): OwnerCacheEntry {
    const saveStore = useSaveStore()
    const lines = saveStore.getLinesByPt(ptId)
    const sig = ownerSigOf(lines, saveStore.lineGroupsOwnerSig)
    const hit = ownerCache.get(ptId)
    if(hit && sigEqual(hit.sig, sig))
        return hit
    const groups = saveStore.save?.lineGroups
    const def = defaultLineGroupOf(useConfigStore().config.lineGroupDefault)
    const mains = familyMainLines(ptId)
    const gids = new Set<number>()
    let hasUngrouped = false
    for(const l of lines){
        if(l.group !== undefined)
            gids.add(l.group)
        else
            hasUngrouped = true
    }
    const candidates = (groups ?? []).filter(g => gids.has(g.id))
    if(hasUngrouped && def)
        candidates.push(def)
    const entry: OwnerCacheEntry = {
        sig,
        chainLine: pickPriorityOwner(mains.filter(hasChain)),
        chainGroup: pickPriorityOwner(candidates.filter(hasChain)),
        paramsLine: pickPriorityOwner(mains.filter(hasParams)),
        paramsGroup: pickPriorityOwner(candidates.filter(hasParams))
    }
    ownerCache.set(ptId, entry)
    return entry
}

/** 链归属 line+group 合并取用（逐点热路径：单次签名构建/比对，单次 store 取用；
 *  返回缓存条目本体，不逐点分配） */
export function getStaStyleChainOwnersMemo(ptId: number): OwnerCacheEntry {
    return ownerCacheEntryOf(ptId)
}

/**
 * 参数分层的线路级归属（2026-11-10 批次 A2，§9.4 拍板 2）：与链归属同一竞争
 * 规则，但候选 = 设了 staStyleParams 的族内主线（**不要求设链**——链与参数是
 * 正交字段，设参数不设链的线路不应成为死配置；两者都设时同一规则自然同主）。
 * 支线参数不生效（代表线路恒为族内主线，同支线链规则）
 */
export function getStaStyleParamsOwnerLine(ptId: number): Line | undefined {
    return pickPriorityOwner(familyMainLines(ptId).filter(hasParams))
}

/** 参数分层的组级归属：同 getStaStyleParamsOwnerLine，候选 = 设了参数的组 */
export function getStaStyleParamsOwnerGroup(ptId: number): LineGroup | undefined {
    return pickPriorityOwner(candidateGroups(ptId).filter(hasParams))
}

/**
 * 参数分层预合并（§9.4 拍板 1/3；2026-12-07 修订：取消 2026-11-13"参数跟随
 * 认领"静态近似过滤，改 tagStyle 口径"参数恒参与合并"——拍板作废说明见
 * leveled-chains.md §9.4）：把"点覆盖 ?? 归属线路 ?? 归属线路组"按键预合并
 * 成一张单元值表（点 > 线 > 组逐键覆盖），供 collect 填入
 * StaPointInfo.styleParams——resolveStyleParams/clusterEffectiveParams 签名与
 * 决议口径不变（并入 unit 层）。三层全缺省返回 undefined（零开销短路）；
 * 仅点层有值时返回原引用（与分层前逐字节一致，行为不变）。
 * 链是否认领某类别只影响**绘制归属**，不再影响**参数可达性**——同名参数
 * 只被声明它的样式消费，未消费即无害；静态近似按"单元自身类别"推断绘制者，
 * 传染让绘制者来自另一类别时结构性误伤（实际在画的样式拿不到本层参数）
 */
/**
 * mergeLeveledStaStyleParams 的 memo：键 = 点对象（WeakMap，跨存档随点回收，
 * 避免 id 串台），条目记录三级 params 引用——输入引用全同即返回上次合并
 * 结果（引用稳定）。项目约定参数经"换引用"修改（cascadeRuntime §6），
 * 与各级 memo 的失效口径一致；原位改值须 clearStaCascadeMemo（同既有约定）。
 * 引用稳定性使 clusterCvsWorker 的录制指纹得以按引用快照比对（免每帧
 * JSON.stringify 全图参数）。
 */
interface MergedParamsMemoEntry {
    line: unknown
    group: unknown
    pt: unknown
    result: StyleParamValues | undefined
}
const mergedParamsMemo = new WeakMap<ControlPoint, MergedParamsMemoEntry>()
export function mergeLeveledStaStyleParams(
    pt: ControlPoint
): StyleParamValues | undefined {
    const oc = ownerCacheEntryOf(pt.id)
    const lineP = oc.paramsLine?.staStyleParams
    const groupP = oc.paramsGroup?.staStyleParams
    const ptP = pt.staStyleParams
    if(!lineP && !groupP)
        return ptP
    const hit = mergedParamsMemo.get(pt)
    if(hit && hit.line === oc.paramsLine && hit.group === oc.paramsGroup
        && hit.pt === pt.staStyleParams)
        return hit.result
    const result = { ...groupP, ...lineP, ...ptP }
    mergedParamsMemo.set(pt, { line: oc.paramsLine, group: oc.paramsGroup, pt: pt.staStyleParams, result })
    return result
}
