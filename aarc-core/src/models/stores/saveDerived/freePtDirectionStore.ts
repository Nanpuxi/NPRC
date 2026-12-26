// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { computed } from "vue";
import { defineStore } from "pinia";
import { useSaveStore } from "../saveStore";
import { ControlPoint } from "aarc-core/models/save";
import { Coord } from "aarc-core/models/coord";
import {
    AdjacentSeg as PtAdjacentSeg,
    computePtDirectionInfo,
    mergePtDirectionInfos,
    PtDirectionInfo
} from "aarc-core/utils/ptUtils/ptDirection";

export type { PtDirectionInfo } from "aarc-core/utils/ptUtils/ptDirection";

export interface AdjacentSeg {
    prev?: ControlPoint
    next?: ControlPoint
}

export const useFreePtDirectionStore = defineStore('freePtDirection', () => {
    const saveStore = useSaveStore()

    // 点可能出现在多条线路中（或同一条线路的多个位置），每次出现都有独立的
    // prev/next；全部保留，供吸附候选按每次出现分别生成后合并（十字形候选等）
    const adjacentSegsMap = computed<Record<number, AdjacentSeg[] | undefined>>(() => {
        const save = saveStore.save
        if (!save) return {}
        const res: Record<number, AdjacentSeg[] | undefined> = {}
        for (const pt of save.points) {
            if (!pt.free) continue
            const segs = saveStore.adjacentSegs(pt.id)
            for (const seg of segs) {
                const idx = seg.pts.findIndex(p => p.id === pt.id)
                if (idx === -1) continue
                const list = res[pt.id] ?? []
                list.push({
                    prev: seg.pts[idx - 1],
                    next: seg.pts[idx + 1]
                })
                res[pt.id] = list
            }
        }
        return res
    })

    const directionInfosMap = computed<Record<number, PtDirectionInfo[] | undefined>>(() => {
        const segs = adjacentSegsMap.value
        const res: Record<number, PtDirectionInfo[] | undefined> = {}
        for (const [ptIdStr, segList] of Object.entries(segs)) {
            const ptId = Number(ptIdStr)
            const pt = saveStore.getPtById(ptId)
            if (!pt || !segList) continue
            res[ptId] = segList.map(seg => {
                const adjSeg: PtAdjacentSeg = {
                    prev: seg.prev ? { pos: seg.prev.pos } : undefined,
                    next: seg.next ? { pos: seg.next.pos } : undefined
                }
                return computePtDirectionInfo(pt.pos, adjSeg)
            })
        }
        return res
    })

    /** 第一次出现的相邻段 */
    function getAdjacentSeg(ptId: number): AdjacentSeg | undefined {
        return adjacentSegsMap.value[ptId]?.[0]
    }

    /** 每次出现（每条线路）各自的方向信息，供吸附候选生成使用 */
    function getPtDirectionInfos(ptId: number): PtDirectionInfo[] | undefined {
        return directionInfosMap.value[ptId]
    }

    /** 合并视图：prev/next 取第一次出现，all 为各次出现方向的并集（供渲染方向选择使用） */
    function getPtDirectionInfo(ptId: number): PtDirectionInfo | undefined {
        const infos = directionInfosMap.value[ptId]
        if (!infos || infos.length === 0) return undefined
        return mergePtDirectionInfos(infos)
    }

    function getPtDirections(ptId: number): Coord[] {
        return getPtDirectionInfo(ptId)?.all ?? []
    }

    return {
        adjacentSegsMap,
        directionInfosMap,
        getAdjacentSeg,
        getPtDirectionInfos,
        getPtDirectionInfo,
        getPtDirections
    }
})
