// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { FormalPt } from "aarc-core/models/coord"
import { formalize } from "aarc-core/utils/lineUtils/formalize"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useEnvStore } from "aarc-core/models/stores/envStore"
import { useSelectionStore } from "aarc-core/models/stores/selectionStore"
import { useFormalizedLineStore } from "aarc-core/models/stores/saveDerived/formalizedLineStore"
import { useStaNameRectStore } from "aarc-core/models/stores/saveDerived/staNameRectStore"
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore"
import { useSliceResolverStore } from "aarc-core/models/stores/saveDerived/slice/sliceResolverStore"
import { buildCellInfoMap } from "aarc-core/models/stores/saveDerived/slice/sliceCellInfo"
import { collectLineStaListStations } from "aarc-core/models/stores/saveDerived/slice/staList"
import { useClusterCvsWorker } from "../cvs/workers/clusterCvsWorker"
import { collectClusterInfo, collectPointInfo, getStaPalette } from "../cvs/staStyle/collect"
import { stripClusterInfo, stripPointInfo } from "../cvs/staStyle/sandboxHost"
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore"
import { toolDataEpoch } from "./epoch"
import {
    CustomToolData, CustomToolNeedsSlice, StaListsSliceEntry, ToolLiveSelection, ToolRenderFrameContext
} from "./types"

/**
 * 工具数据快照收集（docs/diy-custom-tool/README.md §4.3/§4.4）。
 * 按 needs 声明装配纯数据（存档切片 JSON 深拷贝去响应式 Proxy；派生切片复用
 * staStyle 收集管线与 formalizedLine/staNameRect/lineState 派生 store——
 * 脚本难重算的动态数据一律由宿主供给）。新鲜度走 epoch 方案（getToolData
 * 按 [needs, epoch] 缓存），不逐帧序列化。
 */

/** JSON 深拷贝：存档数据为纯 JSON（无函数/循环引用），且需去除响应式 Proxy */
function plain<T>(v: T): T {
    return JSON.parse(JSON.stringify(v)) as T
}

function collectToolData(needs: readonly CustomToolNeedsSlice[]): CustomToolData {
    const saveStore = useSaveStore()
    const save = saveStore.save
    const data: CustomToolData = {}
    if(!save)
        return data
    for(const n of needs){
        switch(n){
            case 'points':
                data.points = plain(save.points)
                break
            case 'lines':
                data.lines = plain(save.lines)
                break
            case 'lineGroups':
                data.lineGroups = plain(save.lineGroups ?? [])
                break
            case 'textTags':
                data.textTags = plain(save.textTags)
                break
            case 'pointLinks':
                data.pointLinks = plain(save.pointLinks ?? [])
                break
            case 'config':
                data.config = plain(save.config)
                break
            case 'meta':
                data.meta = plain(save.meta)
                break
            case 'cvsSize':
                data.cvsSize = [saveStore.cvsWidth, saveStore.cvsHeight]
                break
            case 'staRender': {
                // 团取全量（skipViewFilter）：快照新鲜度按 epoch，视角移动不 bump，
                // 视口过滤会让快照随平移漂移。strip 摊平惰性 getter（tangent/nameNormal）
                // 并去 Proxy，结果可结构化克隆
                const points = save.points.map(p => stripPointInfo(collectPointInfo(p)))
                const clusters = useClusterCvsWorker().getClustersRenderingData(true)
                    .map(p => stripClusterInfo(collectClusterInfo(p.pts, p.coords, p.maxStaSize, p.bbox, p.ill, p.isFromLink ?? false)))
                data.staRender = { points, clusters }
                break
            }
            case 'formalLines': {
                // 惰性缓存优先（getLinesFormalPts），未命中即时 formalize（同 resolveFormalPts 语义）
                const flStore = useFormalizedLineStore()
                data.formalLines = save.lines.map(l => ({
                    id: l.id,
                    pts: (flStore.getLinesFormalPts(l.id) ?? formalize(saveStore.getPtsByIds(l.pts)))
                        .map((fp: FormalPt) => ({
                            pos: [fp.pos[0], fp.pos[1]] as [number, number],
                            free: fp.free ?? false,
                            ptId: fp.ptId
                        }))
                }))
                break
            }
            case 'staNameRects': {
                const out: Record<number, unknown> = {}
                useStaNameRectStore().enumerateStaNameRects((id, r) => {
                    out[id] = plain(r)
                })
                data.staNameRects = out
                break
            }
            case 'lineColors': {
                const lineStateStore = useLineStateStore()
                data.lineColors = save.lines.map(l => ({ id: l.id, color: lineStateStore.getLineActualColor(l) }))
                break
            }
            case 'staLists': {
                // §11 派生切片：与 sliceEditor UI 完全同源（站点行经
                // collectLineStaListStations 共用，角色行经 buildCellInfoMap 共用，
                // 端点解析走 sliceResolverStore 同一缓存）
                const resolver = useSliceResolverStore()
                data.staLists = save.lines.map((line): StaListsSliceEntry => {
                    const stations = collectLineStaListStations(line)
                    const timeSlices = plain(save.timeSlices?.filter(s => s.line === line.id) ?? [])
                    const styleSlices = plain(save.styleSlices?.filter(s => s.line === line.id) ?? [])
                    const timeRows = buildCellInfoMap(timeSlices, resolver.timeSliceIndices, stations.length)
                    const styleRows = buildCellInfoMap(styleSlices, resolver.styleSliceIndices, stations.length)
                    return {
                        lineId: line.id,
                        stations,
                        timeSlices,
                        styleSlices,
                        rows: stations.map((_, i) => ({
                            time: timeRows.get(i) ?? { role: 'empty', isStartOrEnd: false, isPureStartOrEnd: false },
                            style: styleRows.get(i) ?? { role: 'empty', isStartOrEnd: false, isPureStartOrEnd: false }
                        }))
                    }
                })
                break
            }
        }
    }
    return data
}

/** 快照缓存：[needs 排序键, epoch] → 数据（单 epoch 内多工具/多帧复用同一份） */
const snapshotCache = new Map<string, { epoch: number, data: CustomToolData }>()

/** 取当前 needs 的数据快照：同 epoch 命中缓存，否则同步收集一份 */
export function getToolData(needs: readonly CustomToolNeedsSlice[]): CustomToolData {
    const key = [...needs].sort().join(',')
    const epoch = toolDataEpoch()
    const hit = snapshotCache.get(key)
    if(hit && hit.epoch === epoch)
        return hit.data
    const data = collectToolData(needs)
    snapshotCache.set(key, { epoch, data })
    return data
}

/** 当前帧上下文（工具 palette 与 StaRenderFrameContext 同源，经 getStaPalette 取全量） */
export function getToolFrameContext(): ToolRenderFrameContext {
    const saveStore = useSaveStore()
    const renderOptionsStore = useRenderOptionsStore()
    return {
        exporting: renderOptionsStore.exporting,
        transparentMode: false,
        cvsSize: [saveStore.cvsWidth, saveStore.cvsHeight],
        palette: getStaPalette()
    }
}

/**
 * §11 activeOverlay 通路：绕开 [needs, epoch] 快照缓存的现收入口。
 * 拖动中 save 被实时改写但不触发渲染提交（epoch 不 bump），epoch 缓存会给出
 * 拖动前快照——active 通路按"每次请求现收一份"保证数据新鲜（50ms tick 内
 * 仅在实时签名变化时才会真正发起请求，拷贝开销可控）。
 */
export function getToolDataFresh(needs: readonly CustomToolNeedsSlice[]): CustomToolData {
    return collectToolData(needs)
}

/** 当前实时选择态（纯 id 快照；点/标签分桶，排序后给出保证序列化键序稳定） */
export function getToolLiveSelection(): ToolLiveSelection {
    const envStore = useEnvStore()
    const { ptIds, tagIds } = useSelectionStore().selectedIdSets()
    return {
        ...(envStore.activePt ? { activePtId: envStore.activePt.id } : {}),
        ...(envStore.activeLine ? { activeLineId: envStore.activeLine.id } : {}),
        ...(envStore.activeTextTag ? { activeTextTagId: envStore.activeTextTag.id } : {}),
        selectedPtIds: [...ptIds].sort((a, b) => a - b),
        selectedTextTagIds: [...tagIds].sort((a, b) => a - b)
    }
}

/** activeOverlay 通路的帧上下文：mainCvs 帧 + 实时选择态 */
export function getActiveToolFrameContext(): ToolRenderFrameContext {
    return { ...getToolFrameContext(), selection: getToolLiveSelection() }
}

/**
 * activeOverlay 通路的实时签名原料：除 frame/values/epoch 外的"拖动中会每帧变、
 * 但不体现在 id 集合里"的活状态（激活/选中对象的实时坐标）。进入录制缓存键——
 * 坐标一变即重新请求录制，工具绘制得以实时跟随拖动；不动时键稳定、零往返。
 * 输出为可 JSON 序列化的纯数据。
 */
export function getActiveToolLiveState(): unknown {
    const envStore = useEnvStore()
    const selectionStore = useSelectionStore()
    const ptPos = (p: { id: number, pos: [number, number], nameP?: [number, number] }) =>
        [p.id, p.pos, p.nameP ?? null] as const
    const selPts: unknown[] = []
    const selTags: unknown[] = []
    for(const s of selectionStore.selected){
        if('dir' in s)
            selPts.push(ptPos(s))
        else
            selTags.push([s.id, s.pos])
    }
    selPts.sort((a, b) => (a as number[])[0] - (b as number[])[0])
    selTags.sort((a, b) => (a as number[])[0] - (b as number[])[0])
    return {
        ap: envStore.activePt ? ptPos(envStore.activePt) : 0,
        al: envStore.activeLine?.id ?? 0,
        at: envStore.activeTextTag ? [envStore.activeTextTag.id, envStore.activeTextTag.pos] : 0,
        mv: (envStore.movingPoint ? 1 : 0) | (envStore.movingTextTag ? 2 : 0),
        sp: selPts,
        st: selTags
    }
}
