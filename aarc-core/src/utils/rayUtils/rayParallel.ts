// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { FormalRay, SgnCoord } from "aarc-core/models/coord";
import { isZero } from "aarc-core/utils/sgn";
import { coordCrossProduct, coordDotProduct } from "../coordUtils/coordMath";

export function rayParallel(a:FormalRay, b:FormalRay){
    return wayParallel(a.way, b.way)
}
export function rayPerpendicular(a:FormalRay, b:FormalRay){
    return wayPerpendicular(a.way, b.way)
}
export function raySameWay(a:FormalRay, b:FormalRay){
    return waySameWay(a.way, b.way)
}
export function rayRel(a:FormalRay, b:FormalRay, inverted?:boolean){
    return wayRel(a.way, b.way, inverted)
}

export function wayParallel(a:SgnCoord, b:SgnCoord){
    return isZero(coordCrossProduct(a, b))
}
export function wayPerpendicular(a:SgnCoord, b:SgnCoord){
    return isZero(coordDotProduct(a, b))
}
export function waySameWay(a:SgnCoord, b:SgnCoord){
    const [a1, a2] = a;
    const [b1, b2] = b;
    return a1===b1 && a2===b2
}

export type WayRel = 'parallel'|'90'|'45'|'135'
export function wayRel(a:SgnCoord, b:SgnCoord, inverted?:boolean):WayRel{
    if(wayParallel(a,b))
        return 'parallel'
    const dot = coordDotProduct(a,b)
    if(isZero(dot))
        return '90'
    let close = dot > 0
    if(inverted)
        close = !close
    if(close)
        return '45'
    return '135'
}