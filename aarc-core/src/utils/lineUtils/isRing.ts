// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { FormalPt } from "aarc-core/models/coord";
import { ControlPoint, Line } from "aarc-core/models/save";
import { isSameCoord } from "../sgn";

function getPtIds(line:Line|number[]|ControlPoint[]){
    if('length' in line && line.length<=2)
        return []
    let ptIds:number[] = []
    if('name' in line){
        ptIds = line.pts
    }else if(typeof line[0] === 'number'){
        ptIds = line as number[]
    }else{
        ptIds = (line as ControlPoint[]).map(x=>x.id)
    }
    return ptIds
}
export function isRing(line:Line|number[]|ControlPoint[]){
    const ptIds = getPtIds(line)
    if(ptIds.length<=2)
        return
    return ptIds[0] === ptIds[ptIds.length-1]
}
export function isRingByFormalPts(formalPts:FormalPt[]){
    if(formalPts.length<=2)
        return
    const first = formalPts[0]
    const last = formalPts[formalPts.length-1]
    return isSameCoord(first.pos, last.pos)
}
export function getByIndexInRing(line:Line|number[], idx:number){
    const ptIds = getPtIds(line)
    const maxIdx = ptIds.length-1
    if(idx>=0 && idx<=maxIdx){
        return ptIds[idx]
    }else if(idx<0){
        const diff = 0 - idx
        if(diff < ptIds.length-1){
            return ptIds[ptIds.length - diff - 1]
        }
    }else{
        const diff = idx - maxIdx
        if(diff < ptIds.length-1){
            return ptIds[diff]
        }
    }
}
export function isSameIdxInLine(line:Line|number[], idxA:number, idxB:number){
    if(isRing(line)){
        const ptIds = getPtIds(line)
        const maxIdx = ptIds.length-1
        if(idxA === maxIdx)
            idxA = 0
        if(idxB === maxIdx)
            idxB = 0
    }
    return idxA === idxB
}
export function getMayRingLinePtIds(line:Line){
    if(isRing(line))
        return line.pts.slice(0, line.pts.length-1)
    return [...line.pts]
}