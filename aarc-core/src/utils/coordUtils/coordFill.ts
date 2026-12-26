// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import { PosRel } from "./coordRel";

export function coordFill(a:Coord, b:Coord, xDiff:number, yDiff:number,
    posRel:PosRel, reversed:boolean, type:"top"|"bottom"|"midVert"|"midInc"):Coord[]
{
    const res = coordFillUnordered(a, b, xDiff, yDiff, posRel, type);
    if(reversed)
        res.reverse()
    return res
}
function coordFillUnordered(a:Coord, b:Coord, xDiff:number, yDiff:number,
    posRel:PosRel, type:"top"|"bottom"|"midVert"|"midInc"):Coord[]
{
    if(posRel=='l' || posRel=='u' || posRel=='lu' || posRel == 'ur'){
        return []
    }
    if(posRel=='llu'){
        if(type=='top'){
            const bias = - xDiff + yDiff
            return [[a[0]+bias, a[1]]]
        }else if(type=='bottom'){
            const bias = - xDiff + yDiff
            return [[b[0]-bias, b[1]]]
        }else if(type=='midInc'){
            const bias = (- xDiff + yDiff)/2
            return [[a[0]+bias, a[1]], [b[0]-bias, b[1]]]
        }else{
            const bias = -yDiff/2
            return [[a[0]+bias, a[1]+bias], [b[0]-bias, b[1]-bias]]
        }
    }else if(posRel=='luu'){
        if(type=='top'){
            const bias = xDiff - yDiff
            return [[b[0], b[1]-bias]]
        }else if(type=='bottom'){
            const bias = xDiff - yDiff
            return [[a[0], a[1]+bias]]
        }else if(type=='midInc'){
            const bias = (xDiff - yDiff)/2
            return [[a[0], a[1]+bias], [b[0], b[1]-bias]]
        }else{
            const bias = -xDiff/2
            return [[a[0]+bias, a[1]+bias], [b[0]-bias, b[1]-bias]]
        }
    }else if(posRel=='uur'){
        if(type=='top'){
            const bias = -xDiff - yDiff
            return [[b[0], b[1]-bias]]
        }else if(type=='bottom'){
            const bias = -xDiff - yDiff
            return [[a[0], a[1]+bias]]
        }else if(type=='midInc'){
            const bias = (-xDiff - yDiff)/2
            return [[a[0], a[1]+bias], [b[0], b[1]-bias]]
        }else{
            const bias = -xDiff/2
            return [[a[0]+bias, a[1]-bias], [b[0]-bias, b[1]+bias]]
        }
    }else if(posRel=='urr'){
        if(type=='top'){
            const bias = xDiff + yDiff
            return [[a[0]-bias, a[1]]]
        }else if(type=='bottom'){
            const bias = xDiff + yDiff
            return [[b[0]+bias, b[1]]]
        }else if(type=='midInc'){
            const bias = (xDiff + yDiff)/2
            return [[a[0]-bias, a[1]], [b[0]+bias, b[1]]]
        }else{
            const bias = yDiff/2
            return [[a[0]+bias, a[1]-bias], [b[0]-bias, b[1]+bias]]
        }
    }
    return []
}