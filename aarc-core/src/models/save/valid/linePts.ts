// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save } from "../../save"

/**
 * 自愈：清理线路点序列（Line.pts）中的悬空点 id（点实体已从 points 中删除，id 仍残留）。
 *
 * 危害：渲染按 getPtsByIds 解析后的点数组 formalize（afterIdxEqv 相对解析后数组），
 * 而 span 切分（lineSpanStore.flattenLine）按原始 id 数组算索引——悬空 id 使两套索引
 * 错位，span 截取不到任何 formal 点，整条线"不可见但可点击"。
 *
 * 来源：本地删除路径（removePt/tryMergePt/delLine）都维护了引用一致性；悬空 id 由
 * 协作远程 op 引入——line.pts 作为 line 的属性被 $upd 整体覆盖（LWW），与 points 数组
 * 上独立的 $rm 删点无法保持原子，并发交错时含已删点的旧 pts 数组会被写回。
 */
export function healDanglingLinePts(obj: Pick<Save, 'points' | 'lines'>): { lineId: number, removedIds: number[] }[] {
    const ptIds = new Set(obj.points.map(p => p.id))
    const healed: { lineId: number, removedIds: number[] }[] = []
    for (const line of obj.lines) {
        if (!line || !Array.isArray(line.pts))
            continue
        const removed = line.pts.filter(id => !ptIds.has(id))
        if (removed.length > 0) {
            line.pts = line.pts.filter(id => ptIds.has(id))
            healed.push({ lineId: line.id, removedIds: removed })
        }
    }
    if (healed.length > 0) {
        console.warn(`[规范化]已清理 ${healed.length} 条线路的悬空点id`, healed)
    }
    return healed
}
