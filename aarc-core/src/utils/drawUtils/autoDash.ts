// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord";
import { coordDist } from "../coordUtils/coordDist";

/**
 * 根据两点间的距离自动设置虚线属性，使得两端正好是dash实心部分，且长度尽量维持原状
 * @param pos0 起始点
 * @param pos1 终止点
 * @param dashSize 虚线长度
 * @param dashGap 虚线间隔
 */
export function autoDash(pos0:Coord, pos1:Coord, dashSize:number, dashGap:number):[number, number]{
    const dist = coordDist(pos0, pos1)
    if(dist<=dashSize)
        return [dashSize, dashGap]
    const distAndOneGap = dist + dashGap
    const dashCount = Math.round(distAndOneGap / (dashSize + dashGap))
    const actualLength = dashCount * (dashSize + dashGap)
    const sizeRatio = distAndOneGap / actualLength
    return [
        dashSize * sizeRatio,
        dashGap * sizeRatio
    ]
}