// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import {
    coordSub,
    coordTo0DistSq,
    makeCoordLength1
} from "aarc-core/utils/coordUtils/coordMath";
import { isZero } from "aarc-core/utils/sgn";

export interface AdjacentSeg {
    prev?: { pos: Coord }
    next?: { pos: Coord }
}

export interface PtDirectionInfo {
    /** 前一个邻点的位置，以及从当前点指向前一个邻点的单位方向 */
    prev?: { pos: Coord; dir: Coord }
    /** 后一个邻点的位置，以及从当前点指向后一个邻点的单位方向 */
    next?: { pos: Coord; dir: Coord }
    /** 所有非退化方向（去重后，映射到 [0, π) 区间） */
    all: Coord[]
}

/** 将方向映射到 [0, π) 区间：y < 0  flip；y == 0 且 x < 0  flip */
function normalizeDirToRange(dir: Coord): Coord {
    if (dir[1] < 0 || (isZero(dir[1]) && dir[0] < 0)) {
        return [-dir[0], -dir[1]]
    }
    return dir
}

function addUniqueDir(dirs: Coord[], dir: Coord) {
    const normalized = normalizeDirToRange(dir)
    const exists = dirs.some(d =>
        isZero(d[0] - normalized[0]) && isZero(d[1] - normalized[1])
    )
    if (!exists) {
        dirs.push(normalized)
    }
}

/**
 * 根据点的相邻段计算其方向信息。
 *
 * @param pos 当前点坐标
 * @param adjacentSeg 前后相邻点；undefined 表示孤立点
 * @returns 包含 prev/next 方向及所有唯一方向的 PtDirectionInfo
 */
export function computePtDirectionInfo(
    pos: Coord,
    adjacentSeg: AdjacentSeg | undefined
): PtDirectionInfo {
    const res: PtDirectionInfo = { all: [] }
    if (!adjacentSeg) {
        return res
    }

    const prev = adjacentSeg.prev
    const next = adjacentSeg.next

    if (prev !== undefined && !isZero(coordTo0DistSq(coordSub(prev.pos, pos)))) {
        const dir = makeCoordLength1(coordSub(prev.pos, pos))
        res.prev = { pos: prev.pos, dir }
        addUniqueDir(res.all, dir)
    }

    if (next !== undefined && !isZero(coordTo0DistSq(coordSub(next.pos, pos)))) {
        const dir = makeCoordLength1(coordSub(next.pos, pos))
        res.next = { pos: next.pos, dir }
        addUniqueDir(res.all, dir)
    }

    return res
}

/** 只取所有唯一方向 */
export function computePtDirections(
    pos: Coord,
    adjacentSeg: AdjacentSeg | undefined
): Coord[] {
    return computePtDirectionInfo(pos, adjacentSeg).all
}

/**
 * 合并点多次出现（多条线路）的方向信息：
 * prev/next 取首个含有它们的出现（保持与"第一次出现"语义一致），
 * all 为各次出现方向的并集（去重，均已在 [0, π) 区间）
 */
export function mergePtDirectionInfos(infos: PtDirectionInfo[]): PtDirectionInfo {
    const res: PtDirectionInfo = { all: [] }
    for (const info of infos) {
        if (!res.prev && info.prev)
            res.prev = info.prev
        if (!res.next && info.next)
            res.next = info.next
        for (const d of info.all)
            addUniqueDir(res.all, d)
    }
    return res
}
