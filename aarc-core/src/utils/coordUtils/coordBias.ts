// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord, SgnCoord, SgnNumber } from "aarc-core/models/coord";
import { sqrt2half } from "../consts";

export function applyBias(a:Coord, bias:SgnCoord, dist:number):Coord{
    if(bias[0] != 0 && bias[1] != 0){
        dist*=sqrt2half
    }
    return [
        a[0] + bias[0] * dist,
        a[1] + bias[1] * dist
    ]
}

/**
 * 沿任意浮点方向向量 offset 一段距离。
 * 与 applyBias 不同：此处 way 应为已归一化的浮点方向，不对对角线做 sqrt2half 修正。
 */
export function applyBiasFree(a:Coord, way:Coord, dist:number):Coord{
    return [
        a[0] + way[0] * dist,
        a[1] + way[1] * dist
    ]
}

export function revBias(bias:SgnCoord):SgnCoord{
    return [-bias[0] as SgnNumber, -bias[1] as SgnNumber]
}