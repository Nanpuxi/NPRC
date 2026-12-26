// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { StyleParamDecl } from "./params"

/**
 * 参数行"来源样式/接管状态"标注（2026-12-08，docs/diy/todo/param-item-display.md）：
 * 参数表单的每一行标注两件事——该参数由链上哪个样式声明（来源样式）、该样式
 * 此刻是否实际认领本单元/本标签的绘制（接管状态）。staStyle/tagStyle 两侧共用；
 * 接管判定用运行时探针（peekPointClaim/peekTagClaim），不用静态近似——参数
 * 恒参与合并后，"接管"纯为运行时绘制判定，与参数可达性解耦。
 */

/** 接管状态：
 * - claiming：本样式认领（content/none；none 为显式画空，同样截断链）
 * - defer：本样式顺延给链上下一个
 * - blocked：上级样式已认领，本样式轮不到
 * - pending：判定中（录制未到达/信息签名已变，或上级结论未定）
 * - unavailable：无法判定（非沙箱样式无探针） */
export type StyleParamClaim = 'claiming' | 'defer' | 'blocked' | 'pending' | 'unavailable'

/** 参数行的来源样式标注（claim 缺省 = 不标注接管状态：线/组面板无单一单元实例，v1 留空） */
export interface StyleParamRowNote {
    /** 来源样式显示名 */
    name: string
    claim?: StyleParamClaim
}

/** 探针四态（与 chain.ts/scope.ts 的 claimOf 协议一致） */
export type StyleClaimProbeResult = 'content' | 'none' | 'defer' | 'unknown'

/**
 * 链序遍历链上各样式的认领探针，产出逐样式接管标注（键 = 样式 id）。
 * 链序语义：首个认领者接管绘制，其后各级一律 blocked；某级判定中/无探针时，
 * 其后各级"是否轮到自己认领"同样不可定（pending/unavailable 向下传染为
 * pending）——但已知认领者之后的条目不受此影响，仍记 blocked（无论上级
 * 结论如何都轮不到）。同一 id 多次出现（staStyle 跨级"同 key 不同 scope"
 * 视为不同条目）只保留首次——与参数声明并集"同名合并、链序优先"同口径
 */
export function collectStyleClaimNotes<S extends { id: string, displayName: string }>(
    styles: readonly S[],
    probeOf: (s: S) => (() => StyleClaimProbeResult) | undefined
): Record<string, StyleParamRowNote> {
    const out: Record<string, StyleParamRowNote> = {}
    let blocked = false
    let pendingAbove = false
    for(const s of styles){
        if(s.id in out)
            continue
        let claim: StyleParamClaim
        if(blocked){
            claim = 'blocked'
        }else{
            const probe = probeOf(s)
            if(!probe){
                claim = 'unavailable'
                pendingAbove = true
            }else{
                const c = probe()
                if(c === 'content' || c === 'none'){
                    claim = pendingAbove ? 'pending' : 'claiming'
                    blocked = true
                }else if(c === 'defer'){
                    claim = pendingAbove ? 'pending' : 'defer'
                }else{
                    claim = 'pending'
                    pendingAbove = true
                }
            }
        }
        out[s.id] = { name: s.displayName || s.id, claim }
    }
    return out
}

/** 声明并集行（cascadeDescribe 的 *LeveledParamDecls 产物）通用的 styleId 字段 */
export interface StyleParamDeclRowLike {
    decl: StyleParamDecl
    styleId: string
}

/**
 * 逐样式标注 → 按参数名键控的行标注（StyleParamsForm 的 rowNotes prop 形状）：
 * 同名参数已被并集去重，直接逐行映射即可
 */
export function rowNotesByParamName(rows: readonly StyleParamDeclRowLike[],
    byStyle: Record<string, StyleParamRowNote>): Record<string, StyleParamRowNote> {
    const out: Record<string, StyleParamRowNote> = {}
    for(const r of rows){
        const n = byStyle[r.styleId]
        if(n)
            out[r.decl.name] = n
    }
    return out
}

/** 线/组级面板用：只标注来源样式名、不标注接管状态（无单一单元实例可探针） */
export function nameOnlyRowNotes(rows: readonly StyleParamDeclRowLike[],
    nameOf: (styleId: string) => string): Record<string, StyleParamRowNote> {
    const out: Record<string, StyleParamRowNote> = {}
    for(const r of rows)
        out[r.decl.name] = { name: nameOf(r.styleId) }
    return out
}
