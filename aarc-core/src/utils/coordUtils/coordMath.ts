// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, SgnCoord } from "aarc-core/models/coord";
import { sgnCoord } from "../sgn";

export function coordAdd(a:Coord, b:Coord):Coord{
    return [a[0]+b[0], a[1]+b[1]]
}
export function coordSub(a:Coord, b:Coord):Coord{
    return [a[0]-b[0], a[1]-b[1]]
}
export function coordInv(a:Coord):Coord{
    return [-a[0], -a[1]]
}
export function coordSubSgn(a:Coord, b:Coord):SgnCoord{
    return sgnCoord(coordSub(a, b))
}
export function coordTo0DistSq(a:Coord):number{
    return a[0]**2 + a[1]**2
}
export function coordTo0Dist(a:Coord):number{
    return Math.sqrt(coordTo0DistSq(a))
}
export function coordMut(a:Coord, c:number):Coord{
    return [a[0]*c, a[1]*c]
}
export function coordAvg(a:Coord, b:Coord):Coord{
    return coordMut(coordAdd(a, b), 0.5)
}
export function coordCrossProduct(a:Coord, b:Coord):number{
    return a[0]*b[1] - a[1]*b[0]
}
export function coordDotProduct(a:Coord, b:Coord):number{
    return a[0]*b[0] + a[1]*b[1]
}
export function coordAngle(a:Coord, b:Coord):number{
    const prod = coordDotProduct(a, b)
    const aLength = coordTo0Dist(a)
    const bLength = coordTo0Dist(b)
    const arcCosParam = prod / (aLength * bLength)
    return Math.acos(arcCosParam)
}

export function coordTwinShrink(fixed:Coord, move:Coord, by:number){
    const diff = coordSub(fixed, move)
    const diffLength = Math.sqrt(coordTo0DistSq(diff))
    const diffModified = coordMut(diff, by/diffLength)
    return coordAdd(move, diffModified)
}
export function coordTwinExtend(head:Coord, afterHead:Coord, by:number){
    const diff = coordSub(head, afterHead)
    const diffLength = Math.sqrt(coordTo0DistSq(diff))
    const adjusted = coordMut(diff, by/diffLength)
    return coordAdd(head, adjusted)
}

/** 将向量的长度归一化为 1（零向量返回 [0,0]） */
export function makeCoordLength1(v:Coord):Coord{
    const len = Math.hypot(v[0], v[1])
    if(len === 0) return [0, 0]
    return [v[0] / len, v[1] / len]
}