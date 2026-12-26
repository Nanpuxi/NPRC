// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { StaStyleScope, StaStyleSpread } from "aarc-core/models/config"
import { ControlPointSta } from "aarc-core/models/save"
import { StyleParamDecl } from "../recordCanvas/params"
import { StaClusterInfo, StaClusterLayeredCanvas, StaLinkInfo, StaLinkLayeredCanvas, StaMeta, StaPointInfo, StaCanvas, StaRenderFrameContext, StaRelatedLineInfo, StationStyle } from "./types"
import { defaultStaStyle } from "./defaultStaStyle"

/**
 * 链上样式的单元类别作用域（2026-11-04，config.staStyleChainScopes）：
 * 用户在样式链每个条目上按类别勾选（单线站/单点换乘站/车站团/车站团成员，
 * 全默认勾选）；取消勾选的类别，该样式不认领，按"样式自己放弃"的同一 defer
 * 语义顺延给链上下一样式——绘制（drawPoint/drawCluster/drawLink）、meta
 * （noStaName/noLeader 等）与认领探针（peekPointClaim）三通道一并顺延。
 *
 * 既有 defer 是解析期静态接线（SandboxedStaStyle.deferTarget），无法表达
 * "同一样式对 A 单元认领、对 B 单元跳过"的逐单元动态判定，故以本包装器
 * 在每次调用时判定并就地转发（next 在链解析时接线，链尾 = defaultStaStyle）。
 */

/** 沙箱样式的认领探针（与 chain.ts 链式 meta 同一协议）；非沙箱样式无此接口 */
interface StaStyleClaimable {
    peekPointClaim(info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown'
}
function claimOf(style: StationStyle, info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown' {
    const probe = style as Partial<StaStyleClaimable>
    return typeof probe.peekPointClaim === 'function'
        ? probe.peekPointClaim(info)
        : 'unknown'
}

/** 所属线路族数：parent||id 去重（与 defaultStaStyle 的 isRelatedLineFamily 同口径，
 *  族内主线+支线视觉上是同一个站，不按字面线路数误判为换乘站） */
function familyCount(lines: StaRelatedLineInfo[]): number {
    const ids = new Set<number>()
    for(const l of lines)
        ids.add(l.parent ?? l.id)
    return ids.size
}

/**
 * 点级渲染单元的作用域类别键；null = 不受作用域约束（plain 非车站点），恒认领。
 * 真实团成员（inCluster）→ 'clusterMember'；其余车站点按线路族数分单线/换乘；
 * 链接端点伪集群成员（inLinkCluster）在点级仍按自身族数归类（其团级渲染由
 * drawCluster 承担，归 'cluster'）
 */
export function staPointScopeKey(info: StaPointInfo): keyof StaStyleScope | null {
    if(info.inCluster)
        return 'clusterMember'
    if(info.sta !== ControlPointSta.sta)
        return null
    return familyCount(info.relatedLines) <= 1 ? 'singleLine' : 'singlePtTransfer'
}

/**
 * 团级渲染单元一律归 'cluster'：真实团、链接端点伪集群、asIs 链接团三者
 * 同为"车站团"勾选范围（pointLink 的 drawLink 亦归此类，见 ScopedStaStyle.drawLink）
 */
export function staClusterScopeKey(): keyof StaStyleScope {
    return 'cluster'
}

/** 类别是否被作用域允许（缺省/缺项 = 允许；null 类别恒允许） */
export function staScopeAllowed(scope: StaStyleScope | undefined, key: keyof StaStyleScope | null): boolean {
    if(key === null)
        return true
    return scope?.[key] ?? true
}

/** 作用域是否含至少一个取消勾选（无则无需包装，零开销直通） */
export function staScopeHasAnyOff(scope: StaStyleScope | undefined): boolean {
    if(!scope)
        return false
    return scope.singleLine === false
        || scope.singlePtTransfer === false
        || scope.cluster === false
        || scope.clusterMember === false
}

/**
 * scope 配置的归一化签名（2026-11-11 去重规则修订，leveled-chains.md §4.1）：
 * 级联跨级去重的复合键组成部分——仅记录被取消勾选的类别（固定顺序），
 * 全勾选/未设置 → 空串。同 key 但 scope 配置不同的条目视为不同条目
 * （支持"同一样式在两级各挂不同认领范围"）；同 key 同 scope 仍去重
 */
export function staScopeDedupSig(scope: StaStyleScope | undefined): string {
    if(!scope)
        return ''
    const off: string[] = []
    if(scope.singleLine === false) off.push('singleLine')
    if(scope.singlePtTransfer === false) off.push('singlePtTransfer')
    if(scope.cluster === false) off.push('cluster')
    if(scope.clusterMember === false) off.push('clusterMember')
    return off.join(',')
}

/**
 * 单元类别勾选框定义（2026-11-10 批次 C，UI 共享）：全局样式链面板
 * （StaStylesConfig）与各级链编辑器（StaStyleChainEditor）共用同一份
 * 标签/悬停说明，顺序即渲染顺序
 */
export const staScopeCheckboxDefs: readonly { key: keyof StaStyleScope, label: string, title: string }[] = [
    { key: 'singleLine', label: '单线站', title: '只属于一条线路（族）的未聚团车站' },
    { key: 'singlePtTransfer', label: '单点换乘站', title: '同一点上有多条线路（族）的未聚团车站' },
    { key: 'cluster', label: '车站团', title: '换乘团、链接端点的团状渲染与点链接（换乘通道/连接线）' },
    { key: 'clusterMember', label: '车站团成员', title: '换乘团内各成员点的点级绘制（通常被团覆盖）' },
]

/**
 * 传染性三态选项定义（2026-11-10 批次 C，UI 共享，§4.4）：全局样式链面板与
 * 各级链编辑器共用。off（缺省）= 仅团自身；cluster = 团 + 全成员点；
 * link = 沿非 dot 点连接洪泛至整个"团-链接连通分量"
 */
export const staSpreadOptions: readonly { value: StaStyleSpread, label: string, title: string }[] = [
    { value: 'off', label: '关', title: '赢得车站团时只画团本身，成员点的点级绘制各按自身级联' },
    { value: 'cluster', label: '团内', title: '赢得车站团时统一接管全团成员点的点级绘制与站名' },
    { value: 'link', label: '点连接', title: '沿点连接（换乘通道/连接线）洪泛，统一接管整个连通区域内的车站团、成员点与链接' },
]

/**
 * 作用域包装器：包住链上一个样式，对取消勾选的类别逐单元顺延到 next。
 * id/recVersion/clusterZOrder/paramDecls 等静态属性全部代理内层（id 与内层
 * 相同，避免录制指纹无谓失效）；内层沙箱样式的 deferTarget 由链解析指向
 * 下一个包装器，样式自身 defer 同样经过下游作用域过滤
 */
export class ScopedStaStyle implements StationStyle {
    /** 链上下一个样式（resolveStaStyleChain 解析时接线；链尾 = defaultStaStyle） */
    next: StationStyle = defaultStaStyle
    constructor(readonly inner: StationStyle, readonly scope: StaStyleScope) {}
    get id(){ return this.inner.id }
    get displayName(){ return this.inner.displayName }
    get recVersion(){ return this.inner.recVersion }
    get clusterZOrder(){ return this.inner.clusterZOrder }
    get paramDecls(): readonly StyleParamDecl[] | undefined { return this.inner.paramDecls }
    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext){
        const target = staScopeAllowed(this.scope, staPointScopeKey(info)) ? this.inner : this.next
        target.drawPoint(info, ctx, frame)
    }
    drawCluster(info: StaClusterInfo, slots: StaClusterLayeredCanvas, frame: StaRenderFrameContext){
        const target = staScopeAllowed(this.scope, staClusterScopeKey()) ? this.inner : this.next
        target.drawCluster(info, slots, frame)
    }
    drawLink(info: StaLinkInfo, layers: StaLinkLayeredCanvas, frame: StaRenderFrameContext){
        //pointLink 归"车站团"勾选范围
        const target = staScopeAllowed(this.scope, staClusterScopeKey()) ? this.inner : this.next
        target.drawLink?.(info, layers, frame)
    }
    meta(info: StaPointInfo | StaClusterInfo): StaMeta {
        if('outline' in info)
            return staScopeAllowed(this.scope, staClusterScopeKey())
                ? this.inner.meta(info) : this.next.meta(info)
        return staScopeAllowed(this.scope, staPointScopeKey(info))
            ? this.inner.meta(info) : this.next.meta(info)
    }
    peekPointClaim(info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown' {
        if(!staScopeAllowed(this.scope, staPointScopeKey(info)))
            return 'defer'
        return claimOf(this.inner, info)
    }
}
