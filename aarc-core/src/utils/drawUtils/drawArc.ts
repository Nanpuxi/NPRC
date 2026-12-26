// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, FormalRay, FreeRay, twinPts2Ray } from "aarc-core/models/coord";
import { makeCoordLength1 } from "../coordUtils/coordMath";
import { CvsContext } from "aarc-core/models/cvs/common/cvsContext";
import { formalArcGeometry, freeArcGeometry } from "./arcGeometry";

export function drawArcByThreePoints(
    ctx:CvsContext,
    a:Coord,
    b:Coord,
    c:Coord,
    mode:'formal'|'free' = 'formal'
){
    if(mode === 'free'){
        const ray0:FreeRay = {source:a, way:makeCoordLength1([b[0]-a[0], b[1]-a[1]])}
        const ray1:FreeRay = {source:c, way:makeCoordLength1([c[0]-b[0], c[1]-b[1]])}
        return drawArcByFreeRays(ctx, ray0, ray1)
    }
    const ray0 = twinPts2Ray(a, b)
    const ray1 = twinPts2Ray(b, c)
    ray1.source = c
    return drawArcByFormalRays(ctx, ray0, ray1)
}

export function drawArcByFormalRays(ctx:CvsContext, a:FormalRay, b:FormalRay, radius?:number){
    const geo = formalArcGeometry(a, b, radius)
    if(!geo){
        ctx.lineTo(...b.source)
        return
    }
    ctx.arc(...geo.center, geo.radius, geo.startAngle, geo.endAngle, geo.counterClockwise)
}

export function drawArcByFreeRays(ctx:CvsContext, a:FreeRay, b:FreeRay, radius?:number){
    const geo = freeArcGeometry(a, b, radius)
    if(!geo){
        ctx.lineTo(...b.source)
        return
    }
    ctx.arc(...geo.center, geo.radius, geo.startAngle, geo.endAngle, geo.counterClockwise)
}
