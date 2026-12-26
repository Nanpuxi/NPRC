// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import { PathPrimitive, pointAtArcLength } from "aarc-core/utils/lineUtils/linePathPrimitives";
import { intervalArcRange } from "aarc-core/utils/lineUtils/sampleLinePath";

/**
 * 单个控制点区间的中点（精确解：弧长范围取半后 pointAtArcLength）。
 * 区间不存在（或整段零长）时返回 undefined。
 */
export function intervalMidpoint(prims: PathPrimitive[], idx: number): Coord | undefined {
    const range = intervalArcRange(prims, idx)
    if (!range)
        return undefined
    return pointAtArcLength(prims, (range[0] + range[1]) / 2)
}

/**
 * 所有控制点区间的中点，按路径走向排序。
 *
 * 遍历图元 spanIdxRange[0] 的 distinct 值（保持图元顺序即路径顺序），
 * 跳过 intervalArcRange 无结果的索引。本函数不感知 Line/formal 点/半径来源，
 * 任何能构造出 PathPrimitive[] 的调用方都可直接使用。
 */
export function intervalMidpoints(prims: PathPrimitive[]): Coord[] {
    const out: Coord[] = []
    const seen = new Set<number>()
    for (const p of prims) {
        const idx = p.spanIdxRange[0]
        if (seen.has(idx))
            continue
        seen.add(idx)
        const mid = intervalMidpoint(prims, idx)
        if (mid)
            out.push(mid)
    }
    return out
}
