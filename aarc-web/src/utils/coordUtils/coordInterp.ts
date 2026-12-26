// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import { coordDist } from "aarc-core/utils/coordUtils/coordDist";

export function coordInterpRange(coord:Coord[], maxDist:number){
    const res:Coord[] = []
    for(let i=0;i<coord.length-1;i++){
        const a = coord[i]
        const b = coord[i+1]
        if(i==0)
            res.push(a)
        const interped = coordInterp(a, b, maxDist)
        res.push(...interped)
        res.push(b)
    }
    return res
}
export function coordInterp(a:Coord, b:Coord, maxDist:number){
    const dist = coordDist(a, b);
    const count = Math.ceil(dist/maxDist);
    if(count < 1)
        return [];
    const xDiffUnit = (b[0] - a[0])/count
    const yDiffUnit = (b[1] - a[1])/count
    const res:Coord[] = []
    for(let i=1;i<count;i++){
        res.push([a[0]+xDiffUnit*i, a[1]+yDiffUnit*i])
    }
    return res;
}