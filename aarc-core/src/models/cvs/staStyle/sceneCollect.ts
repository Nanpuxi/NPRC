// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { LineType } from "aarc-core/models/save"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore"
import { formalize } from "aarc-core/utils/lineUtils/formalize"
import { useClusterCvsWorker, createClusterPaintResolver } from "../workers/clusterCvsWorker"
import { usePointCvsWorker } from "../workers/pointCvsWorker"
import { usePointLinkCvsWorker } from "../workers/pointLinkCvsWorker"
import { collectClusterInfo, collectPointInfo, getStaPalette } from "./collect"
import {
    StaClusterInfo, StaLinkInfo, StaPaint, StaPaintResolver, StaPalette,
    StaPointInfo, StaRenderFrameContext
} from "./types"

/**
 * 实战场景收集（docs/diy-sta-style/ai-authoring.md"实战数据渲染"）：
 * 从当前已装载的存档收集全图点/团/链接的渲染信息与逐单元 paint 解析器，
 * 供样式 lab 以真实存档驱动样式脚本并回放（PNG 画廊的 @real 图）。
 * resolver 与编辑器运行时同源：点级复用 pointCvsWorker.createPointPaintResolver、
 * 团级复用 createClusterPaintResolver、链接级复刻 renderAllLinks 的内联 resolver
 * （palette ref 直取，line ref 回退 palette.mark——链接不感知线路色）。
 * 收集出的 info 可脱离收集时的 pinia 使用：tangent/nameNormal 惰性 getter 闭包
 * 捕获收集时的 store 实例（changelog 2026-10-28），resolver 亦为创建时捕获的
 * store 闭包。
 * 调用前必须完成存档装载（saveStore.save = normalizeSave(...) → ensureLinesOrdered，
 * 复用既有 pinia 时还需 resetDerivedStores）。
 */

export interface StaSceneUnit<T> {
    info: T
    resolve: StaPaintResolver
}

/** 线路底衬（实战图的空间参考；简化画法：formal 折线 + 实际色，无转角弧/线型样式） */
export interface StaSceneLineUnderlay {
    coords: Coord[]
    color: string
    width: number
}

export interface StaStyleScene {
    palette: StaPalette
    /** 固定为非导出、非透明帧 + 真实 palette（原子样例库已覆盖其余帧场景） */
    frame: StaRenderFrameContext
    points: StaSceneUnit<StaPointInfo>[]
    clusters: StaSceneUnit<StaClusterInfo>[]
    links: StaSceneUnit<StaLinkInfo>[]
    lines: StaSceneLineUnderlay[]
    cvsWidth: number
    cvsHeight: number
}

export function collectStaStyleScene(): StaStyleScene | undefined {
    const saveStore = useSaveStore()
    const save = saveStore.save
    if(!save)
        return undefined
    const cs = useConfigStore()
    const palette = getStaPalette()
    const frame: StaRenderFrameContext = { exporting: false, transparentMode: false, palette }

    const pointWorker = usePointCvsWorker()
    const points = save.points.map(pt => {
        const info = collectPointInfo(pt)
        return { info, resolve: pointWorker.createPointPaintResolver(info, palette) }
    })

    // 团：含链接端点伪集群与 isFromLink 团；视野剔除在块边界未初始化时退化（node/lab 全量返回）
    const clusterWorker = useClusterCvsWorker()
    const clusters = clusterWorker.getClustersRenderingData().map(p => ({
        info: collectClusterInfo(p.pts, p.coords, p.maxStaSize, p.bbox, p.ill, p.isFromLink ?? false),
        resolve: createClusterPaintResolver(p.pts, palette)
    }))

    const linkWorker = usePointLinkCvsWorker()
    const links = linkWorker.collectLinks().map(l => ({
        info: l.info,
        resolve: ((paint: StaPaint) => {
            if(typeof paint === 'string')
                return paint
            if(paint.$colorRef === 'palette')
                return palette[paint.key]
            return palette.mark
        }) as StaPaintResolver
    }))

    const lineStateStore = useLineStateStore()
    const lines = (save.lines ?? [])
        .filter(l => l.type === LineType.common)
        .map(l => ({
            coords: formalize(saveStore.getPtsByIds(l.pts)).map(fp => fp.pos),
            color: lineStateStore.getLineActualColor(l),
            width: cs.config.lineWidth * (l.width ?? 1)
        }))

    return {
        palette, frame, points, clusters, links, lines,
        cvsWidth: saveStore.cvsWidth, cvsHeight: saveStore.cvsHeight
    }
}
