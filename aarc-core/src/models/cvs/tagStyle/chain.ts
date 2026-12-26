// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { resolveStyleParams, StyleParamValues } from "../recordCanvas/params"
import { TagCanvas, TagInfo, TagMeta, TagRenderFrameContext, TagStyle } from "./types"
import { defaultTagStyle } from "./defaultTagStyle"
import { SandboxedTagStyle } from "./sandboxHost"
import { getTagStyle } from "./registry"

/**
 * 样式链（2026-10-29 批次 C，对标 staStyle/chain.ts）：多个样式按优先级依次
 * 接管渲染——某标签返回空录制/defer 时沿链下传，链尾由内置 default 兜底；
 * 显式 none 截断链。委托传递靠 SandboxedTagStyle.deferTarget 链接
 * （resolveTagStyleChain 解析时重接），本类只是 worker 侧的统一 TagStyle
 * 入口（id/recVersion 聚合 + 链式 meta）。
 */

/** 沙箱样式的认领探针（peekTagClaim）；非沙箱样式无此接口，链 meta 按"无法判定"处理 */
interface TagStyleClaimable {
    peekTagClaim(info: TagInfo): 'content' | 'none' | 'defer' | 'unknown'
}
function claimOf(style: TagStyle, info: TagInfo): 'content' | 'none' | 'defer' | 'unknown' {
    const probe = style as Partial<TagStyleClaimable>
    return typeof probe.peekTagClaim === 'function'
        ? probe.peekTagClaim(info)
        : 'unknown'
}

export class TagStyleChain implements TagStyle {
    readonly id: string
    readonly displayName = '样式链'
    /** 录制内容版本 = 各子样式之和：任一子样式录制到达都须触发宿主重录指纹 */
    get recVersion(): number {
        return this.styles.reduce((s, x) => s + (x.recVersion ?? 0), 0)
    }
    constructor(readonly styles: TagStyle[]){
        this.id = 'chain:' + styles.map(s => s.id).join('|')
    }
    drawTag(info: TagInfo, ctx: TagCanvas, frame: TagRenderFrameContext){
        //委托沿子样式的 deferTarget 链接传递，首样式即整条链
        return this.styles[0].drawTag(info, ctx, frame)
    }
    /**
     * 链式 meta：第一个"认领"该标签的子样式的 meta 生效（content/none = 认领；
     * none 为显式画空，同样截断链）；defer = 下传；unknown = 当帧无法判定
     * （录制未到达/签名已变），回 {}——同"沙箱录制未到达"语义，宿主按
     * default 公式重测 rect
     */
    meta(info: TagInfo): TagMeta {
        for(const style of this.styles){
            if(style === defaultTagStyle)
                return {}
            const claim = claimOf(style, info)
            if(claim === 'content' || claim === 'none')
                return style.meta?.(info) ?? {}
            if(claim === 'unknown')
                return {}
            //defer → 链中下一个
        }
        return {}
    }
}

/**
 * 解析样式链配置为可渲染的 TagStyle：
 * - chain 非空 → 按序取注册表；未注册 id / 'default' 终止解析（其后忽略，链尾隐式 default 兜底）
 * - chain 为空 → 全部由 defaultTagStyle 绘制
 * - 0 个有效子样式 → defaultTagStyle；1 个 → 该样式；多个 → TagStyleChain
 * - 重复 id 跳过：同一样式出现两次会把 deferTarget 接成自己，defer 时无限递归
 * 副作用：重写每个沙箱子样式的 deferTarget（下一个；最后一个 = defaultTagStyle），
 * 使 defer 沿链下传；单样式/无链时重置回 default。worker 每帧调用，wiring 即时刷新
 */
export function resolveTagStyleChain(chain?: string[]): TagStyle {
    const ids = chain ?? []
    const styles: TagStyle[] = []
    const seen = new Set<string>()
    for(const id of ids){
        if(seen.has(id))
            continue
        seen.add(id)
        const style = getTagStyle(id)
        if(style === defaultTagStyle)
            break
        styles.push(style)
    }
    const last = styles[styles.length - 1]
    for(let i = 0; i < styles.length; i++){
        const next = i + 1 < styles.length ? styles[i + 1] : defaultTagStyle
        if(styles[i] instanceof SandboxedTagStyle)
            (styles[i] as SandboxedTagStyle).setDeferTarget(next)
    }
    if(styles.length === 0)
        return defaultTagStyle
    if(styles.length === 1){
        //单样式选择：defer 目标重置回 default（清掉上一次链解析的 wiring）
        if(last instanceof SandboxedTagStyle)
            last.setDeferTarget(undefined)
        return last
    }
    return new TagStyleChain(styles)
}

/** worker 统一入口：按当前 config 解析生效样式（链或单样式） */
export function getActiveTagStyle(): TagStyle {
    return resolveTagStyleChain(useConfigStore().config.tagStyleChain)
}

/**
 * 导出前排空用的沙箱样式集合：全局链 ∪ 存档内全部标签/线路/线路组链 ∪
 * 默认分组链（config.lineGroupDefault.tagStyleChain）引用的沙箱样式并集
 * （注册表过滤、按 key 去重，对标 staStyle/cascadeRuntime.ts 的
 * getAllLeveledSandboxedStaStyles）——级联（2026-11-29，cascade.ts）后任一级
 * 链上的沙箱样式都可能参与渲染，预热与等待须覆盖全集。链解析终止语义
 * （'default'/未注册 id）在此处不重演——并集本就是超集，多余的样式只被
 * 多等一次排空，无副作用
 */
export function getSandboxedTagStylesInChain(): SandboxedTagStyle[] {
    const ids = new Set<string>()
    const cfg = useConfigStore().config
    cfg.tagStyleChain?.forEach(id => ids.add(id))
    const save = useSaveStore().save
    save?.textTags?.forEach(t => t.tagStyleChain?.forEach(id => ids.add(id)))
    save?.lines?.forEach(l => l.tagStyleChain?.forEach(id => ids.add(id)))
    save?.lineGroups?.forEach(g => g.tagStyleChain?.forEach(id => ids.add(id)))
    cfg.lineGroupDefault?.tagStyleChain?.forEach(id => ids.add(id))
    const out: SandboxedTagStyle[] = []
    for(const id of ids){
        const s = getTagStyle(id)
        if(s instanceof SandboxedTagStyle)
            out.push(s)
    }
    return out
}

/**
 * 生效链各级样式的决议参数（2026-11，docs/diy-style-params/README.md）：
 * 外层录制签名（collect.ts tagStamp）的组成部分——链 defer 时同一 info 沿链下传，
 * 任一子样式的参数（全局值或本标签的单元级覆盖）都可能影响最终录制，故逐子样式
 * 按其声明与全局值决议后全部进签名。未声明参数的样式贡献 {}（零开销）。
 * 注意与 SandboxedTagStyle.effectiveParams 保持同一决议口径（内部签名用）
 */
export function resolveTagChainParams(style: TagStyle, unitValues?: StyleParamValues): StyleParamValues[] {
    const styles = style instanceof TagStyleChain ? style.styles : [style]
    const cfg = useConfigStore().config.tagStyleParams
    return styles.map(s => resolveStyleParams(s.paramDecls, cfg[s.id], unitValues))
}
