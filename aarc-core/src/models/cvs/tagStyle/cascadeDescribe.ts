// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Line, LineGroup, TextTag } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { StyleParamDecl, StyleParamValues, resolveStyleParams } from "../recordCanvas/params"
import { StyleParamRowNote, collectStyleClaimNotes } from "../recordCanvas/paramRowNotes"
import { getTagStyle, tagStyleRecsVersion, tagStyleRegistryVersion } from "./registry"
import { defaultTagStyle } from "./defaultTagStyle"
import { defaultLineGroupOf } from "../staStyle/defaultGroup"
import { getTagStyleForTag, resolveTagCascadeOwners } from "./cascade"
import { TagStyleChain } from "./chain"
import { collectTagInfo } from "./collect"
import { TagInfo } from "./types"

/**
 * 标签样式级联预览（2026-11-29，仿 staStyle/cascadeDescribe.ts）：产出
 * "本层未接管的渲染将依次交由谁"的纯数据描述，线路/线路组两处的样式区块
 * 只渲染本产物，不做任何决议；本函数同时是单测断言对象。决议规则本身与
 * 渲染同源（cascade.ts 的归属解析），保证预览与实际渲染一致。
 */

export type TagCascadeLevelKey = 'tag' | 'line' | 'group' | 'global'

/** 预览单层的一个链条目 */
export interface TagCascadePreviewItem {
    /** 注册表 key（'default' 或 'res:{条目id}'） */
    key: string
    /** 显示名（已加载 = 样式 displayName；未加载 = 存档条目名或占位） */
    name: string
    /** 是否已注册/加载（未注册 id 在解析时截断本级链，UI 可标注） */
    loaded: boolean
    /** 位于本级 'default' 之后：解析时忽略（显式默认截断本级） */
    ignored?: boolean
}

/** 预览单层 */
export interface TagCascadePreviewLevel {
    level: TagCascadeLevelKey
    /** 层标签（'本标签'/'本线路'/'所属线路'/'所属线路组'/'本线路组'/'全局'） */
    label: string
    /** 归属所有者名（线路名/组名；全局层无） */
    ownerName?: string
    /** 本层是否设置了链（chain 非空）；false → UI 显示"未设置，顺延" */
    set: boolean
    items: TagCascadePreviewItem[]
    /** 本层链含显式 'default'：级联到此为止，更低级不再顺延（2026-12-08） */
    cutsBelow?: boolean
    /** 本层被上级链的显式 'default' 截断：不参与级联（2026-12-08） */
    cutOff?: boolean
    /** 附注（支线跟随主线提示等） */
    note?: string
}

export interface TagCascadePreview {
    levels: TagCascadePreviewLevel[]
}

export type TagCascadeTarget =
    { kind: 'tag', tag: TextTag } |
    { kind: 'line', line: Line } |
    { kind: 'group', group: LineGroup }

type TagChainOwnerLike = {
    tagStyleChain?: string[]
}

function describeName(key: string): { name: string, loaded: boolean } {
    if(key === 'default')
        return { name: '默认样式', loaded: true }
    const style = getTagStyle(key)
    if(style !== defaultTagStyle)
        return { name: style.displayName || key, loaded: true }
    const id = Number(key.replace(/^res:/, ''))
    const entry = useSaveStore().save?.tagStyles?.find(x => x.id === id)
    return { name: entry?.name || `样式#${id}`, loaded: false }
}

function describeLevel(level: TagCascadeLevelKey, label: string,
    owner: TagChainOwnerLike | undefined, ownerName?: string): TagCascadePreviewLevel {
    const chain = owner?.tagStyleChain
    const set = !!chain?.length
    let afterDefault = false
    const items: TagCascadePreviewItem[] = (chain ?? []).map(key => {
        const item: TagCascadePreviewItem = { key, ...describeName(key), ignored: afterDefault || undefined }
        if(key === 'default')
            afterDefault = true
        return item
    })
    return { level, label, ownerName, set, items }
}

function globalLevel(): TagCascadePreviewLevel {
    return describeLevel('global', '全局', {
        tagStyleChain: useConfigStore().config.tagStyleChain
    })
}

/** 显式 'default' 级联截断标注（2026-12-08）：截断层置 cutsBelow，
 *  其后各级置 cutOff（与 cascade.ts 的 cut 语义同源） */
function applyDefaultCut(levels: TagCascadePreviewLevel[]): void {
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

/** 线路级目标的级联预览：本线路 → 所属线路组（未指派组 = 默认分组）→ 全局；
 *  支线附"跟随主线"提示（链与组都按主线走，同 cascade.ts 归属解析） */
function describeLine(line: Line): TagCascadePreview {
    const levels: TagCascadePreviewLevel[] = []
    const lineLevel = describeLevel('line', '本线路', line, line.name || '未命名线路')
    if(line.parent !== undefined){
        const save = useSaveStore().save
        const main = save?.lines.find(l => l.id === line.parent)
        lineLevel.note = `本线路为支线：标签样式跟随主线「${main?.name || '未命名线路'}」，此处设置不生效`
    }
    levels.push(lineLevel)
    const save = useSaveStore().save
    const group = line.group === undefined
        ? defaultLineGroupOf(useConfigStore().config.lineGroupDefault)
        : save?.lineGroups?.find(g => g.id === line.group)
    levels.push(describeLevel('group', '所属线路组', group,
        group?.name || (group ? '未命名组' : undefined)))
    levels.push(globalLevel())
    applyDefaultCut(levels)
    return { levels }
}

/** 组级目标的级联预览：本线路组 → 全局 */
function describeGroup(group: LineGroup): TagCascadePreview {
    const levels = [
        describeLevel('group', '本线路组', group,
            group.name || (group.id === 0 ? '默认分组' : '未命名组')),
        globalLevel()
    ]
    applyDefaultCut(levels)
    return { levels }
}

/** 标签级目标的级联预览（2026-12-07 标签级链）：本标签 → 所属线路（仅
 *  forId 标签）→ 所属线路组 → 全局；forId 指向支线时附"跟随主线"提示
 * （归属解析直接复用 cascade.ts 的 resolveTagCascadeOwners，与渲染同源） */
function describeTag(tag: TextTag): TagCascadePreview {
    const levels: TagCascadePreviewLevel[] = []
    levels.push(describeLevel('tag', '本标签', tag))
    const { line, group } = resolveTagCascadeOwners(tag)
    if(line){
        const lineLevel = describeLevel('line', '所属线路', line, line.name || '未命名线路')
        const forLine = tag.forId !== undefined
            ? useSaveStore().getLineById(tag.forId) : undefined
        if(forLine && forLine !== line)
            lineLevel.note = `本标签 forId 指向支线：标签样式跟随主线「${line.name || '未命名线路'}」，支线的链不生效`
        levels.push(lineLevel)
        levels.push(describeLevel('group', '所属线路组', group,
            group?.name || (group ? '未命名组' : undefined)))
    }
    levels.push(globalLevel())
    applyDefaultCut(levels)
    return { levels }
}

/** 级联预览的纯描述：返回目标（标签/线路/线路组）的各级链摘要与附注；UI 只渲染 */
export function describeTagStyleCascade(target: TagCascadeTarget): TagCascadePreview {
    // 同 tagStyleLeveledParamDecls：describeName 的 getTagStyle 非响应式，借注册表
    // 版本建立依赖，样式加载态变化时预览的 loaded/名称同步刷新
    void tagStyleRegistryVersion()
    if(target.kind === 'tag')
        return describeTag(target.tag)
    if(target.kind === 'line')
        return describeLine(target.line)
    return describeGroup(target.group)
}

// ================= 线/组级参数编辑入口的纯函数支撑（2026-11-29，参数分层） =================

/** 参数声明并集的一行（声明 + 所属样式 id；fallback 决议按样式取全局值） */
export interface TagStyleParamDeclRow {
    decl: StyleParamDecl
    styleId: string
}

/**
 * 级联各层链的参数声明并集（线/组级参数编辑入口用）：逐层按解析语义截断
 * （未注册 id 终止本层；显式 'default' 终止本层且更低层不再参与——级联截断），
 * scope='global' 的声明不出现在单元级入口；同名声明合并、链序优先（与标签级
 * 表单"取并集不做认领过滤"同口径——给未被认领的样式设参数只是不生效，无害）。
 * 逻辑同 staStyle 侧 staStyleLeveledParamDecls，换用标签注册表
 */
export function tagStyleLeveledParamDecls(chainsPerLevel: readonly (string[] | undefined)[]): TagStyleParamDeclRow[] {
    // 读注册表版本建立响应式依赖：沙箱样式异步加载完成/重载（register/unregister）
    // 时本并集须重算（getTagStyle 是非响应式 Map 读，无此依赖面板会停留在加载中态）
    void tagStyleRegistryVersion()
    const rows: TagStyleParamDeclRow[] = []
    const seen = new Set<string>()
    outer: for(const chain of chainsPerLevel){
        for(const key of chain ?? []){
            if(key === 'default')
                break outer
            const style = getTagStyle(key)
            if(style === defaultTagStyle)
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
 * （含默认分组）的 tagStyleParams（无则 undefined）；组级表单传 undefined
 * （下层即全局）
 */
export function tagStyleParamFallbacksOf(rows: readonly TagStyleParamDeclRow[],
    lowerUnitValues: StyleParamValues | undefined): StyleParamValues {
    const cfg = useConfigStore().config.tagStyleParams
    const out: StyleParamValues = {}
    for(const r of rows)
        out[r.decl.name] = resolveStyleParams([r.decl], cfg[r.styleId], lowerUnitValues)[r.decl.name]
    return out
}

// ================= 参数行"来源样式/接管状态"标注（2026-12-08，diy/todo/param-item-display.md） =================

/** 样式 id → 显示名（线/组面板"来源样式"标注用；已加载 = displayName，未加载 = 存档条目名/占位） */
export function tagStyleNameOf(styleId: string): string {
    return describeName(styleId).name
}

/**
 * 标签级参数表单的逐样式接管标注：对编辑中标签以运行时探针（peekTagClaim）
 * 按链序判定链上每个样式此刻是否接管本标签的绘制——'unknown'（录制未到达/
 * 信息签名已变）记 pending，借 tagStyleRecsVersion 在录制到达后自然刷新；
 * 非沙箱样式无探针记 unavailable。标注粒度到样式级：同一样式声明的多个
 * 参数共享同一接管结论
 */
export function tagStyleClaimNotesForTag(t: TextTag): Record<string, StyleParamRowNote> {
    // 响应式依赖：注册表版本（样式加载/卸载）+ 录制新鲜度（探针缓存到达）
    void tagStyleRegistryVersion()
    void tagStyleRecsVersion()
    const active = getTagStyleForTag(t)
    if(active === defaultTagStyle)
        return {}
    const styles = active instanceof TagStyleChain ? active.styles : [active]
    const info = collectTagInfo(t, false)
    return collectStyleClaimNotes(styles, s => {
        const probe = s as Partial<{ peekTagClaim(info: TagInfo): 'content' | 'none' | 'defer' | 'unknown' }>
        return typeof probe.peekTagClaim === 'function'
            ? () => probe.peekTagClaim!(info)
            : undefined
    })
}
