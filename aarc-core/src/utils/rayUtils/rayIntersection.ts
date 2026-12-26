// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, FormalRay, FreeRay } from "aarc-core/models/coord";
import { rayToCoordDist } from "./rayToCoordDist";
import { sqrt2, sqrt2half } from "aarc-core/utils/consts";
import { isZero } from "aarc-core/utils/sgn";
import { rayParallel, rayPerpendicular } from "./rayParallel";

export function rayIntersect(a:FormalRay, b:FormalRay, perpOnly?:boolean){
    if(rayParallel(a, b)){
        return
    }
    if(perpOnly && !rayPerpendicular(a, b)){
        return
    }
    let [ax, ay] = a.way;
    let [bx, by] = b.way;
    const dist = rayToCoordDist(b, a.source)
    const aIncline = ax * ay != 0
    const bIncline = bx * by != 0
    if(aIncline)
    {
        ax *= sqrt2half
        ay *= sqrt2half
    }
    let ratio = 1
    if(aIncline !== bIncline){
        ratio = sqrt2
    }
    const res:Coord = [...a.source]
    const xOffset = ax*dist*ratio;
    const yOffset = ay*dist*ratio;
    res[0] += xOffset
    res[1] += yOffset
    if(!isZero(rayToCoordDist(b, res))){
        res[0] -= 2*xOffset
        res[1] -= 2*yOffset
    }
    return res;
    //return res
    // if(!perpOnly)
    //     return res;
    // const aSourceToResWay = twinPts2Ray(a.source, res)
    // if(!raySameWay(aSourceToResWay, a))
    //     return;
    // const bSourceToResWay = twinPts2Ray(b.source, res)
    // if(!raySameWay(bSourceToResWay, b))
    //     return;
    // return res;
}

/** 求两条任意角度射线的交点（按无限直线处理） */
export function freeRayIntersect(a:FreeRay, b:FreeRay):Coord|undefined{
    const [a1, a2] = a.way
    const [b1, b2] = b.way
    const det = a1 * b2 - a2 * b1
    if(isZero(det)){
        return undefined // 平行或共线
    }
    const dx = b.source[0] - a.source[0]
    const dy = b.source[1] - a.source[1]
    const t = (dx * b2 - dy * b1) / det
    return [a.source[0] + t * a1, a.source[1] + t * a2]
}