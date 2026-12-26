// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { StaPalette } from "../cvs/staStyle/types"
import type { CellInfo } from "aarc-core/models/stores/saveDerived/slice/sliceCellInfo"
import type { StaListStationRow } from "aarc-core/models/stores/saveDerived/slice/staList"

/**
 * 自定义工具的领域类型（docs/diy-custom-tool/README.md §4.2/§4.3）。
 * 绘图锚点对应 renderMainCvs 的 pass 边界（"在该 pass 之后绘制"）；
 * needs 切片分存档切片（save 直出）与派生切片（宿主计算，脚本难重算）。
 */

export type CustomToolLayer =
    | 'afterBg'            // 导出背景填充后（最底）
    | 'afterTerrain'       // 地形块后、sunken 标签前
    | 'afterSunkenTags'    // sunken 标签后、团/线路前
    | 'afterLines'         // 线路后、点前
    | 'afterPoints'        // 点后、团+链接块前
    | 'afterClusters'      // 团+链接块后、站名前
    | 'afterStaNames'      // 站名后、非下沉标签前
    | 'afterTextTags'      // 非下沉标签后、广告/水印(cover)前
    | 'overAll'            // 最顶（afterMain 水印后）
    | 'activeOverlay'      // §11：activeCvs 实时层（不进 mainCvs 调度分支与导出）

/** mainCvs 的 9 个渲染锚点（§4.2，renderMainCvs 调度分支用） */
export const CUSTOM_TOOL_LAYERS: readonly CustomToolLayer[] = [
    'afterBg', 'afterTerrain', 'afterSunkenTags', 'afterLines', 'afterPoints',
    'afterClusters', 'afterStaNames', 'afterTextTags', 'overAll'
]

/** 握手可接受的完整 layer 白名单（9 mainCvs 锚点 + activeOverlay） */
export const CUSTOM_TOOL_ALL_LAYERS: readonly CustomToolLayer[] = [
    ...CUSTOM_TOOL_LAYERS, 'activeOverlay'
]

export type CustomToolNeedsSlice =
    | 'points' | 'lines' | 'lineGroups' | 'textTags' | 'pointLinks'
    | 'config' | 'meta' | 'cvsSize'
    | 'staRender' | 'formalLines' | 'staNameRects' | 'lineColors'
    | 'staLists'           // §11：sliceEditor 同款站点列表（含每行 slice 角色）

export const CUSTOM_TOOL_NEED_SLICES: readonly CustomToolNeedsSlice[] = [
    'points', 'lines', 'lineGroups', 'textTags', 'pointLinks',
    'config', 'meta', 'cvsSize',
    'staRender', 'formalLines', 'staNameRects', 'lineColors',
    'staLists'
]

/** 编辑器实时选择态（§11 activeOverlay 通路）：纯 id 快照，不给对象引用 */
export interface ToolLiveSelection {
    activePtId?: number
    activeLineId?: number
    activeTextTagId?: number
    /** 多选集合中的控制点 id（排序后给出，键序稳定） */
    selectedPtIds: number[]
    /** 多选集合中的文本标签 id（排序后给出） */
    selectedTextTagIds: number[]
}

/** 帧级上下文：随每次 draw 请求传入（exporting 进缓存键，导出帧与编辑器帧分桶） */
export interface ToolRenderFrameContext {
    exporting: boolean
    transparentMode: boolean
    cvsSize: [number, number]
    /** 与 StaRenderFrameContext 同源的完整调色板（含尺寸与站名字体） */
    palette: StaPalette
    /** §11：仅 activeOverlay 通路提供（mainCvs 通路缺省） */
    selection?: ToolLiveSelection
}

/** staRender 切片：strip 后的纯数据（StaPointInfo/StaClusterInfo 的摊平形态） */
export interface StaRenderSlice {
    points: ReturnType<typeof import("../cvs/staStyle/sandboxHost").stripPointInfo>[]
    clusters: ReturnType<typeof import("../cvs/staStyle/sandboxHost").stripClusterInfo>[]
}

export interface FormalLineSliceEntry {
    id: number
    pts: { pos: Coord, free: boolean, ptId?: number }[]
}

/** staLists 切片条目：与 sliceEditor 表格完全同源的每线站点列表（§11） */
export interface StaListsSliceEntry {
    lineId: number
    /** 行 = 站点，顺序与 line.pts 一致（collectLineStaListStations，与 UI 共用） */
    stations: StaListStationRow[]
    /** 该线的 time/style 片段（该线过滤后的纯数据副本） */
    timeSlices: unknown[]
    styleSlices: unknown[]
    /** 每行的单元格角色（time/style 各一，CellInfo 形态；rowIdx ↔ stations 索引） */
    rows: { time: CellInfo, style: CellInfo }[]
}

/** 数据快照：按 needs 声明装配的纯数据（全部可结构化克隆） */
export interface CustomToolData {
    points?: unknown
    lines?: unknown
    lineGroups?: unknown
    textTags?: unknown
    pointLinks?: unknown
    config?: unknown
    meta?: unknown
    cvsSize?: [number, number]
    staRender?: StaRenderSlice
    formalLines?: FormalLineSliceEntry[]
    staNameRects?: Record<number, unknown>
    lineColors?: { id: number, color: string }[]
    staLists?: StaListsSliceEntry[]
}

/** emitFile 的文件载荷（toolHost.emitFile api，宿主校验后入文件列表） */
export interface ToolFilePayload {
    type: 'image' | 'text'
    dataUrl?: string
    content?: string
}

/** 文件列表条目（宿主 store 形态，附带元数据） */
export interface ToolFileEntry extends ToolFilePayload {
    name: string
    size: number
    time: number
}

/**
 * §12 toolHost.select 载荷：修改编辑器选中态（视图状态，不进 save/undo/协作）。
 * 激活项缺省 = 不触碰；多选集合按 mode 语义应用。id 一律来自当次 data 快照
 * （宿主应用前做引用存在性预检，任一缺失整体拒绝）。
 */
export interface ToolSelectPayload {
    /** 激活单个控制点（含站名激活语义；站点搜索 centerOnPt 同款） */
    activePtId?: number
    /** 激活单条线路 */
    activeLineId?: number
    /** 激活单个文本标签 */
    activeTextTagId?: number
    /** 多选控制点 id 集合 */
    ptIds?: number[]
    /** 多选文本标签 id 集合 */
    textTagIds?: number[]
    /** 'replace'（缺省）：清空选区后按集合重建；'add'：并入现有选区 */
    mode?: 'replace' | 'add'
}

/** §12 toolHost.focusView 载荷（三选一）：视口居中到逻辑坐标 / 点 / 线路（取 pts 质心） */
export type ToolFocusViewPayload =
    | { pos: [number, number] }
    | { ptId: number }
    | { lineId: number }

/** select 多选集合的总条数上限（防失控脚本刷屏） */
export const TOOL_SELECT_MAX = 1024
