// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, FormalPt } from "aarc-core/models/coord";
import { isZero } from "../sgn";
import { ControlPointDir } from "aarc-core/models/save";

export interface CoordOnLineJudgeConfig{
    readonly clickLineThrs: number,
    readonly clickLineThrsSq: number,
    readonly clickLineThrs_sqrt2_sq: number
}

export interface CoordOnSegmentResult{
    aligned: Coord
    dir: ControlPointDir
}

export function coordOnLineOfFormalPts(c:Coord, pts:FormalPt[], config:CoordOnLineJudgeConfig){
    if(pts.length<=1)
        return false;
    for(let i=0;i<pts.length-1;i++){
        const a = pts[i]
        const b = pts[i+1]
        const betweenRes = coordBetweenFormalPts(c, a, b, config)
        if(betweenRes)
            return {
                aligned: betweenRes.aligned,
                afterPt: a.afterIdxEqv,
                dir: betweenRes.dir
            }
    }
    return false
}

function coordBetweenFormalPts(c:Coord, a:FormalPt, b:FormalPt, config:CoordOnLineJudgeConfig):CoordOnSegmentResult|false{
    const direct = a.free || b.free
    if(direct)
        return coordOnSegment(c, a.pos, b.pos, config)
    return coordOnSegment8Dir(c, a.pos, b.pos, config)
}

/**
 * 8 方向线段点击检测（保持旧行为）。
 * 仅支持水平、垂直、45°、135° 四种方向。
 */
export function coordOnSegment8Dir(c:Coord, a:Coord, b:Coord, config:CoordOnLineJudgeConfig):CoordOnSegmentResult|false{
    if(!coordBetweenBasicCheck(c,a,b, config))
        return false;
    const xDiff = a[0]-b[0]
    const yDiff = a[1]-b[1]
    let aligned:Coord|undefined = undefined;
    let dir:ControlPointDir = ControlPointDir.vertical
    if(isZero(xDiff)){
        if((c[0]-a[0])**2 < config.clickLineThrsSq)
            aligned = [a[0], c[1]]
    }
    else if(isZero(yDiff)){
        if((c[1]-a[1])**2 < config.clickLineThrsSq)
            aligned = [c[0], a[1]]
    }
    else if(xDiff * yDiff>0){
        //斜率为1
        const j = a[1]-a[0]
        if((c[1]-c[0]-j)**2 < config.clickLineThrs_sqrt2_sq){
            const os = (c[1]-c[0]-j)/2
            aligned = [c[0]+os, c[1]-os]
            dir = ControlPointDir.incline
        }
    }else{
        //斜率为-1
        const j = a[1]+a[0]
        if((c[1]+c[0]-j)**2 < config.clickLineThrs_sqrt2_sq){
            const os = (c[1]+c[0]-j)/2
            aligned = [c[0]-os, c[1]-os]
            dir = ControlPointDir.incline
        }
    }
    if(aligned)
        return{
            aligned,
            dir
        }
    return false
}

/**
 * 任意角度线段点击检测。
 * 通过计算点击点到线段所在直线的垂距以及投影是否落在线段内来判断。
 * 适用于自由点相邻的 direct seg。
 */
export function coordOnSegment(c:Coord, a:Coord, b:Coord, config:CoordOnLineJudgeConfig):CoordOnSegmentResult|false{
    if(!coordBetweenBasicCheck(c,a,b, config))
        return false;
    const abX = b[0] - a[0]
    const abY = b[1] - a[1]
    const lenSq = abX * abX + abY * abY
    if(lenSq === 0)
        return false
    const acX = c[0] - a[0]
    const acY = c[1] - a[1]
    const t = Math.max(0, Math.min(1, (acX * abX + acY * abY) / lenSq))
    const projX = a[0] + t * abX
    const projY = a[1] + t * abY
    const distSq = (c[0] - projX) ** 2 + (c[1] - projY) ** 2
    if(distSq >= config.clickLineThrsSq)
        return false
    const dir = isZero(abX) || isZero(abY) ? ControlPointDir.vertical : ControlPointDir.incline
    return {
        aligned: [projX, projY],
        dir
    }
}

function coordBetweenBasicCheck(c:Coord, a:Coord, b:Coord, config: CoordOnLineJudgeConfig){
    let smallerX;
    let biggerX;
    if(a[0]>b[0]){
        smallerX = b[0]
        biggerX = a[0]
    }else{
        smallerX = a[0]
        biggerX = b[0]
    }
    if(c[0]<smallerX-config.clickLineThrs)
        return false
    if(c[0]>biggerX+config.clickLineThrs)
        return false
    let smallerY;
    let biggerY;
    if(a[1]>b[1]){
        smallerY = b[1]
        biggerY = a[1]
    }else{
        smallerY = a[1]
        biggerY = b[1]
    }
    if(c[1]<smallerY-config.clickLineThrs)
        return false
    if(c[1]>biggerY+config.clickLineThrs)
        return false
    return true
}
