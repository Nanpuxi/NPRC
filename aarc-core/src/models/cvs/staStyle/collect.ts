// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { ControlPoint, ControlPointLink, ControlPointLinkType, Line } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore"
import { useFormalizedLineStore } from "aarc-core/models/stores/saveDerived/formalizedLineStore"
import { formalize } from "aarc-core/utils/lineUtils/formalize"
import { AdjacentSeg, computePtDirectionInfo } from "aarc-core/utils/ptUtils/ptDirection"
import { isRing } from "aarc-core/utils/lineUtils/isRing"
import { coordDotProduct, coordTo0Dist } from "aarc-core/utils/coordUtils/coordMath"
import { isZero } from "aarc-core/utils/sgn"
import { ColorRef, StaClusterInfo, StaPalette, StaPointInfo, StaRelatedLineInfo, StaTangent } from "./types"
import { mergeLeveledStaStyleParams } from "./owner"

/** 环境色板：现状车站渲染用到的全部颜色与尺寸配置（含原写死的魔数） */
export function getStaPalette(): StaPalette {
    const cs = useConfigStore()
    return {
        bg: cs.config.bgColor,
        mark: '#999',
        markActive: '#000',
        staFill: cs.config.ptStaFillColor,
        exchange: cs.config.ptStaExchangeLineColor,
        linkMark: '#ccc',
        staSize: cs.config.ptStaSize,
        staLineWidth: cs.config.ptStaLineWidth,
        bareSize: cs.config.ptBareSize,
        bareLineWidth: cs.config.ptBareLineWidth,
        lineWidth: cs.config.lineWidth,
        nameFont: {
            fontSize: cs.config.staNameFontSize,
            font: cs.config.staNameFont,
            weight: cs.config.staNameFontWeight,
            style: cs.config.staNameFontStyle,
            color: cs.config.staNameColor
        },
        nameSubFont: {
            fontSize: cs.config.staNameSubFontSize,
            font: cs.config.staNameSubFont,
            weight: cs.config.staNameSubFontWeight,
            style: cs.config.staNameSubFontStyle,
            color: cs.config.staNameSubColor
        }
    }
}

/**
 * 聚团成员 id 集合：以 getStaClusters() 返回数组的引用作缓存键——cluster 重建
 * （成员增删/邻接更新/配置失效）都会换新数组引用，引用相等即成员关系未变，
 * 避免每个点重复 O(全图) 扫描（同 staNameCvsWorker 的预计算注释）。
 * 点链接伪集群/链接团端点不在 getStaClusters 内，自然得到 false。
 */
let clusteredIdsCache: { clusters: readonly ControlPoint[][], ids: Set<number> } | undefined
function ensureClusteredIds(): Set<number> {
    const clusters = useStaClusterStore().getStaClusters() || []
    if(!clusteredIdsCache || clusteredIdsCache.clusters !== clusters)
        clusteredIdsCache = { clusters, ids: new Set(clusters.flat().map(p => p.id)) }
    return clusteredIdsCache.ids
}

/**
 * 非 dot 点链接端点 id 集合：这些端点会被涂成团样式（伪集群/链接团，见
 * clusterCvsWorker.buildAllPolys；dot 链接端点保持原色，口径同
 * pointLinkStore.getLinkLinkedPts('excludeDot')）。
 * 缓存键 = 数组引用 + 长度：pointLinks 的现有改动方式只有整体替换（filter 重赋）、
 * push、原位 splice 删除，均被该键覆盖；依赖"链接对象创建后不做原位修改"的不变量
 * （若未来支持改链接类型/端点，须同步改此键）。不得用内容序列化作键——
 * 本函数每点每帧调用，stringify 是 O(点数×链接数) 的乘积放大。
 */
let linkEndIdsCache: { links: ControlPointLink[] | undefined, length: number, ids: Set<number> } | undefined
function ensureLinkEndIds(): Set<number> {
    const links = useSaveStore().save?.pointLinks
    const length = links?.length ?? 0
    if(!linkEndIdsCache || linkEndIdsCache.links !== links || linkEndIdsCache.length !== length){
        const ids = new Set<number>()
        if(links){
            for(const l of links){
                if(l.type === ControlPointLinkType.dot)
                    continue
                ids.add(l.pts[0])
                ids.add(l.pts[1])
            }
        }
        linkEndIdsCache = { links, length, ids }
    }
    return linkEndIdsCache.ids
}

/**
 * 收集单个控制点的渲染信息。不触碰 ctx，不改写 pt.sta
 * （自动改写"无车站线型"是渲染副作用，保留在 worker 渲染循环中显式执行）
 */
export function collectPointInfo(pt: ControlPoint, active = false): StaPointInfo {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    const relatedLines = saveStore.getLinesByPt(pt.id).map(l => createLineInfo(pt, l, cs))
    const info: StaPointInfo = {
        id: pt.id,
        pos: pt.pos,
        dir: pt.dir,
        free: !!pt.free,
        sta: pt.sta,
        size: saveStore.getLinesDecidedPtSize(pt.id),
        relatedLines,
        active,
        cvsSize: [saveStore.cvsWidth, saveStore.cvsHeight]
    }
    if(pt.name !== undefined)
        info.name = pt.name
    if(pt.nameS !== undefined)
        info.nameS = pt.nameS
    if(pt.nameP)
        info.nameP = pt.nameP
    if(ensureClusteredIds().has(pt.id))
        info.inCluster = true
    if(ensureLinkEndIds().has(pt.id))
        info.inLinkCluster = true
    // 样式参数单元级覆盖（2026-11-10 批次 A2 分层）：点 ?? 归属线路 ?? 归属线路组
    // 预合并成一张表（cascade.mergeLeveledStaStyleParams）；无线/组参数时返回
    // pt.staStyleParams 原引用（分层前行为逐字节一致）。送入沙箱前由 strip 摊平。
    // 2026-12-07 修订：取消"参数跟随认领"静态近似，参数恒参与合并——链认领
    // 只影响绘制归属，不再影响参数可达性（tagStyle 口径）
    const mergedParams = mergeLeveledStaStyleParams(pt)
    if(mergedParams)
        info.styleParams = mergedParams
    // nameNormal 依赖切线（formal 点查找），样式不读取时零开销，故惰性计算
    Object.defineProperty(info, 'nameNormal', {
        get: () => computeNameNormal(pt, relatedLines),
        enumerable: true,
        configurable: true
    })
    return info
}

/**
 * 站名法向：nameP 归一化后吸附到最近的"垂直于线路方向"单位向量（类型注释见
 * StaPointInfo.nameNormal）。每个切线方向 d 产生一对候选 ±perp(d)，取与归一化
 * nameP 点积最大者；nameP 缺省/零向量、或全部线路无切线时返回 undefined
 */
function computeNameNormal(pt: ControlPoint, relatedLines: StaRelatedLineInfo[]): Coord | undefined {
    const nameP = pt.nameP
    if(!nameP)
        return undefined
    const len = coordTo0Dist(nameP)
    if(isZero(len))
        return undefined
    const n: Coord = [nameP[0] / len, nameP[1] / len]
    //族内主线（无 parent 者）优先，缺省按 relatedLines 顺序（同 default 取色的主线查找）
    const mainIdx = relatedLines.findIndex(l => !l.parent)
    const ordered = mainIdx > 0
        ? [relatedLines[mainIdx], ...relatedLines.slice(0, mainIdx), ...relatedLines.slice(mainIdx + 1)]
        : relatedLines
    for(const l of ordered){
        const t = l.tangent
        if(!t)
            continue
        let best: Coord | undefined
        let bestDot = -Infinity
        for(const d of [t.prev, t.next]){
            if(!d)
                continue
            for(const c of [[-d[1], d[0]], [d[1], -d[0]]] as Coord[]){
                const dot = coordDotProduct(n, c)
                if(dot > bestDot){
                    bestDot = dot
                    best = c
                }
            }
        }
        if(best)
            return best
    }
    return undefined
}

/** 未淡化基础色：colorPre 已解析（与 getSpanActualColor 非淡化分支的线级取值同源） */
export function lineBaseColor(line: Line, cs: ReturnType<typeof useConfigStore>): string {
    return line.colorPre ? cs.getPresetColor(line.colorPre) : line.color
}

function createLineInfo(pt: ControlPoint, line: Line, cs: ReturnType<typeof useConfigStore>): StaRelatedLineInfo {
    const ref: ColorRef = { $colorRef: 'line', lineId: line.id }
    const entry: StaRelatedLineInfo = {
        id: line.id,
        parent: line.parent,
        type: line.type,
        locked: !!line.locked,
        width: line.width,
        nameShort: line.nameShort,
        staNumber: pt.staNumberPerLine?.[line.id],
        runningDir: pt.runningDirPerLine?.[line.id],
        color: {
            // 未淡化状态下的基础色快照：getStaColorFromSpan 非淡化分支的取值（getSpanActualColor 不考虑淡化时即返回本色）
            base: lineBaseColor(line, cs),
            ref
        }
    }
    // 切线方向涉及 formal 点查找，样式不读取时零开销，故惰性计算。
    // getter 闭包捕获收集时刻的 store 实例（而非求值时再 useXxxStore()）：
    // info 脱离收集时的 pinia 后被求值（资源头像场景在临时 pinia 收集、录制时
    // 才读取，changelog 2026-10-28 条）仍按收集时的存档计算，不串宿主数据
    const saveStore = useSaveStore()
    const formalizedLineStore = useFormalizedLineStore()
    Object.defineProperty(entry, 'tangent', {
        get: () => computeTangent(pt, line, saveStore, formalizedLineStore),
        enumerable: true,
        configurable: true
    })
    return entry
}

/**
 * 该线在此点处的切线方向：取渲染折线（formal 点序列，含 justify/45° 折算产生的
 * 衍生拐点）上该点前后相邻顶点算单位方向——转角弧与两侧 formal 直线段相切，
 * 不影响方向，故与屏幕所见线条离开/进入该点的方向一致（而非相邻控制点的弦方向）。
 * 点在线路中出现多次时取第一次出现（同原 adjacentSegs 的 indexOf 语义）；
 * 线路端点或与相邻顶点重合时对应侧缺省；环线闭合点（pts[0]===pts[last]）例外——
 * 环线几何闭合，其 prev 绕回取尾部段的相邻顶点。
 */
function computeTangent(pt: ControlPoint, line: Line,
    saveStore: ReturnType<typeof useSaveStore>,
    formalizedLineStore: ReturnType<typeof useFormalizedLineStore>): StaTangent | undefined {
    const ptIdx = line.pts.indexOf(pt.id)
    if (ptIdx < 0)
        return undefined
    const formalPts = formalizedLineStore.getLinesFormalPts(line.id)
        // 缓存被驱逐（视野外/尚未渲染）时即时 formalize，不回写缓存（同 resolveFormalPts）
        ?? formalize(saveStore.getPtsByIds(line.pts))
    // 控制点顶点带 ptId，衍生拐点没有；ptId + afterIdxEqv 双条件精确定位本次出现
    const k = formalPts.findIndex(fp => fp.ptId === pt.id && fp.afterIdxEqv === ptIdx)
    if (k < 0)
        return undefined
    const adj: AdjacentSeg = {}
    if (k > 0)
        adj.prev = { pos: formalPts[k - 1].pos }
    else if (ptIdx === 0 && isRing(line) && formalPts.length > 2)
        // 环线闭合点的第一次出现位于 formal 序列头部，prev 绕回尾部相邻顶点
        // （formal 序列末元素是闭合点本身，其前一个才是来向顶点）
        adj.prev = { pos: formalPts[formalPts.length - 2].pos }
    if (k < formalPts.length - 1)
        adj.next = { pos: formalPts[k + 1].pos }
    const dirInfo = computePtDirectionInfo(pt.pos, adj)
    const res: StaTangent = {}
    if (dirInfo.prev)
        res.prev = dirInfo.prev.dir
    if (dirInfo.next)
        res.next = dirInfo.next.dir
    return res
}

/** 收集单个渲染团的信息（outline 已由宿主 clustersToPolys 算好） */
export function collectClusterInfo(
    pts: ControlPoint[], outline: Coord[], maxStaSize: number,
    bbox: [number, number, number, number], ill: boolean, isFromLink: boolean
): StaClusterInfo {
    const saveStore = useSaveStore()
    const infos = pts.map(p => collectPointInfo(p))
    // 团级渲染的成员参数表同点级口径（2026-12-07 取消"参数跟随认领"静态近似）：
    // 参数恒参与合并——传染可让团级获胜样式接管成员点绘制，按类别静态过滤会
    // 使实际在画的样式拿不到本层参数（结构性误伤）
    for(let i = 0; i < infos.length; i++){
        const clusterParams = mergeLeveledStaStyleParams(pts[i])
        if(clusterParams)
            infos[i].styleParams = clusterParams
        else
            delete infos[i].styleParams
    }
    return {
        pts: infos,
        outline,
        maxStaSize,
        isFromLink,
        bbox,
        ill,
        cvsSize: [saveStore.cvsWidth, saveStore.cvsHeight]
    }
}
