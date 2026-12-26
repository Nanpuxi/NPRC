// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";

export function coordDistSq(a:Coord, b:Coord){
    const diffX = a[0] - b[0]
    const diffY = a[1] - b[1]
    return diffX**2 + diffY**2 
}
export function coordDist(a:Coord, b:Coord){
    return Math.sqrt(coordDistSq(a,b))
}
export function coordDistSqLessThan(a:Coord, b:Coord, cmp:number){
    const xDiff = a[0] - b[0]
    const diffXSq = (xDiff)**2
    if(diffXSq > cmp)
        return false;
    const yDiff = a[1] - b[1]
    const diffYSq = (yDiff)**2
    if((diffXSq + diffYSq) < cmp){
        return {diffXSq, diffYSq}
    }
    return false
}
export function coordDistSqWithThrs(a:Coord, b:Coord, thrs:number){
    const diffXSq = (a[0] - b[0])**2
    if(diffXSq > thrs)
        return false;
    const diffYSq = (a[1] - b[1])**2
    const res = diffXSq + diffYSq
    if(res < thrs)
        return res
    return false
}