// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { ControlPointDir, ControlPointLinkType, ControlPointRunningDir, ControlPointSta, LineType } from "aarc-core/models/save"
import {
    RecCanvas, RecFont, RecGradient, RecGradientRef, RecInstruction, RecPaintInput,
    RecPaintResolver, RecPatternRef, RecPatternRepetition, RecUnitError,
    isRecDeferRecording, isRecGradientRef, isRecNoneRecording, isRecPatternRef,
    isRecUnitError, recDeferRecording, recNoneRecording
} from "../recordCanvas/types"
import { StyleParamDecl, StyleParamValues } from "../recordCanvas/params"

/**
 * 车站样式解耦的类型定义（docs/diy-sta-style/README.md 第 3、4 节）。
 * 渲染分为"收集信息（本文件的数据结构）"与"画出来（StaCanvas）"两部分；
 * 内置样式直连 CvsContext 绘制（执行适配器），沙箱样式录制指令列表后由宿主回放。
 *
 * 2026-10-28：领域无关的录制画布机制（画布接口/指令集/渐变与 pattern 句柄/
 * defer/none 标记/单元错误标记）已下沉至 models/cvs/recordCanvas/
 * （docs/diy-tag-style/README.md §4.1 批次 A），本文件保留 StaXxx 别名，
 * 各消费方路径与命名不变。
 */

export type PaletteColorKey = 'bg' | 'mark' | 'markActive' | 'staFill' | 'exchange' | 'linkMark'

/**
 * 团级淡化聚合规则（仅团级录制有意义，点级决议无聚合问题）。
 * 规则是静态样式语义，可进录制；淡化状态由回放器每帧按声明求值（文档 8.3-2）
 */
export type ClusterDownplayRule =
    'all'   // 缺省。全成员点全淡化才淡化（视觉保守，default 用）
    | 'any'   // 任一成员点全淡化即淡化
    | 'none'  // 永不淡化

/**
 * line ref 的方向参数：按该点某一线路侧（prev=点序列索引更小的一侧 /
 * next=索引更大的一侧，与 relatedLines[].tangent 同向）的相邻 span 单独决议，
 * 供"交界处两侧淡化状态不同"的方向差异化渲染（文档 8.3-2 方向扩展）；
 * 端点缺该侧 span 时回退常规决议
 */
export type StaLineColorSide = 'prev' | 'next'

/**
 * 颜色引用：录制中不烘焙随时间/强调变化的淡化色，回放时逐帧解析（文档 4.1 约束 7）。
 * - line：按当前录制单元解析（点级按该点相邻 span 决议；团级对团内该线成员点
 *   逐点判定后按 clusterRule 聚合，见文档第 3 节"颜色引用解析规则"）
 * - palette：环境色板取色；团级按 clusterRule 对全体成员点聚合，决议成立则
 *   应用淡化映射；点级第一版决议恒不成立（维持现状不变淡化）
 * line ref 的 atPt：仅团级录制有意义——按指定成员点位置做点级决议（即借用该
 * 成员点的点级决议结果），供"团内空间差异化淡化"样式使用（文档 8.3-2 末条）；
 * 点级录制中按指定点位置决议；atPt 命中时 clusterRule 不参与
 * line ref 的 side：按指定侧的相邻 span 单独决议（可与 atPt 叠加）；
 * 团级聚合时按各成员点该侧 span 判定后按 clusterRule 聚合
 *
 * 字段必须保持扁平（只放原始值，不要嵌套对象/数组）：sandboxHost.ts 的
 * stripPointInfo 用浅拷贝（{ ...ref }）把本类型摊平后送入沙箱，若新增嵌套
 * 字段，浅拷贝会带上内层响应式 Proxy，postMessage 结构化克隆将失败
 * （届时 stripPointInfo 需改深拷贝）
 */
export type ColorRef =
    { $colorRef: 'line', lineId: number, clusterRule?: ClusterDownplayRule, atPt?: number, side?: StaLineColorSide }
    | { $colorRef: 'palette', key: PaletteColorKey, clusterRule?: ClusterDownplayRule }

/** 样式可设置的画笔：字符串色值或语义引用（录制中的渐变以 StaGradientRef 单独并集） */
export type StaPaint = string | ColorRef

// ===== 领域无关机制的 Sta 别名（实现见 models/cvs/recordCanvas/types.ts） =====

/** 渐变句柄（= RecGradient<StaPaint>）：stop 颜色支持 StaPaint 全形态 */
export type StaGradient = RecGradient<StaPaint>
/** 渐变的传输/录制形态：句柄不可结构化克隆，录为 id 引用、回放时重建（约束 5） */
export type StaGradientRef = RecGradientRef
export function isStaGradientRef(v: unknown): v is StaGradientRef {
    return isRecGradientRef(v)
}

/** pattern 重复方式（同 canvas createPattern 的合法枚举） */
export type StaPatternRepetition = RecPatternRepetition
/** pattern 句柄/传输形态：`{ $patternRef: id }` 标记直接进出录制（可结构化克隆） */
export type StaPatternRef = RecPatternRef
export function isStaPatternRef(v: unknown): v is StaPatternRef {
    return isRecPatternRef(v)
}

/** 脚本侧可赋给 fillStyle/strokeStyle 的值：画笔、渐变句柄/pattern 标记或其录制引用 */
export type StaPaintInput = RecPaintInput<StaPaint>

/**
 * 受限 canvas 2D 子集（文档 4.1 约束 3）：即 CvsContext 现有能力中车站渲染用到的部分。
 * 沙箱内为录制实现，宿主内置样式为直连实现；所有坐标为逻辑坐标。
 * drawImage/渐变/pattern（约束 5）已于 2026-10-27 扩两侧——drawImage 收 data URL
 * （宿主 imgCache 解码，未就绪跳过、就绪后重绘补回）；渐变录为 gradient/gradientStop
 * 指令，回放时重建真实渐变；pattern 句柄与传输同形（{ $patternRef } 标记），
 * 录为 pattern 指令，图片解码同 drawImage 走 imgCache。
 * 文本绘制（fillText/strokeText，2026-10-23）：支持 font/textAlign/textBaseline 属性；
 * measureText 不在子集内——沙箱无真实画布可测量，样式用 textAlign/textBaseline 做锚定。
 * 曲线族（2026-10-27）：quadraticCurveTo/bezierCurveTo/arcTo/ellipse/roundRect，
 * 坐标/半径均逻辑单位；roundRect 的 radii 为数值或 4 元组。
 */
export type StaCanvas = RecCanvas<StaPaint>

/**
 * 字体描述（同 CvsContext.font 的取值形态）：fontSize 为逻辑单位，
 * 回放时经 CvsContext 按当前缩放换算为设备像素；font 为字体栈（可换行分隔，
 * 同 config.staNameFont 的约定），weight/style 缺省按 'normal'
 */
export type StaFont = RecFont

/** 回放/执行时把 StaPaint 解析为具体色值 */
export type StaPaintResolver = RecPaintResolver<StaPaint>

/** 内部缓存/传输格式：指令数组（display list） */
export type StaInstruction = RecInstruction<StaPaint>

/** 委托 default 的标记录制（单元素 defer 指令列表，文档 4.1"部分自绘"） */
export function staDeferRecording(): StaInstruction[] {
    return recDeferRecording()
}
/** 判定"委托 default"：空列表（一笔未画）与显式 defer 标记等价（文档 4.1 语义约定） */
export function isStaDeferRecording(intrs: unknown): intrs is StaInstruction[] {
    return isRecDeferRecording(intrs)
}

/** 显式不画的标记录制（单元素 none 指令列表） */
export function staNoneRecording(): StaInstruction[] {
    return recNoneRecording()
}
export function isStaNoneRecording(intrs: unknown): intrs is StaInstruction[] {
    return isRecNoneRecording(intrs)
}

/**
 * 单元级脚本异常标记：沙箱批量入口对每个 info try/catch，单个点/团绘制抛错时
 * 返回本标记代替录制结果；宿主按单元回退 default + warn（非致命，不触发 errored）
 */
export type StaUnitError = RecUnitError
export function isStaUnitError(v: unknown): v is StaUnitError {
    return isRecUnitError(v)
}

/** 环境色板：现状车站渲染用到的颜色与尺寸配置（含原写死的魔数），由宿主传入 */
export interface StaPalette {
    /** 挖空/擦除色（config.bgColor）：十字背景层、非线路族 sta 描边底圆、团 carpet 层（普通模式）、
     *  行驶箭头底色、链接 carpet 槽；挖空不参与淡化，应录字符串色值而非 palette ref */
    bg: string
    /** 默认标记灰 '#999'（原写死）：plain/free 十字；line ref 解析失败兜底 */
    mark: string
    /** active 态 '#000'（原写死）：active 点十字与 sta 描边 */
    markActive: string
    /** 车站填充色（config.ptStaFillColor）：sta 点圆填充、团 core 层描边+填充、链接 core 槽 */
    staFill: string
    /** 换乘描边色（config.ptStaExchangeLineColor）：单点换乘站描边（default drawPoint 非线路族 sta 分支）、
     *  团 body 层（透明模式为 carpet 单遍 alpha 0.7）、链接 body 槽 */
    exchange: string
    /** 链接标记 '#ccc'（原写死）：isFromLink 团的 linkMark 槽描边 */
    linkMark: string
    staSize: number
    staLineWidth: number
    bareSize: number
    bareLineWidth: number
    /** 线路基准宽度（config.lineWidth）；线路实际渲染线宽 = lineWidth × (relatedLines[].width || 1) */
    lineWidth: number
    /**
     * 主站名渲染字体（config.staNameFont/Weight/Style/Color，2026-10-23 起传入）：
     * 与 staNameCvsWorker 的取值同源；fontSize 为基准字号（config.staNameFontSize，
     * 逻辑单位），实际渲染 = 基准 × 点/团倍率链（nameSize/nameSSize 等，宿主未公开
     * 推导公式，样式自行按 info.size 等近似）。空串表示跟随浏览器默认。
     * 供样式自绘站名（配 meta.noStaName）时与宿主站名观感一致
     */
    nameFont: StaFont & { color: string }
    /** 副站名渲染字体（config.staNameSub*），语义同 nameFont */
    nameSubFont: StaFont & { color: string }
}

/** 帧级上下文（每次渲染调用传入） */
export interface StaRenderFrameContext {
    exporting: boolean
    transparentMode: boolean
    palette: StaPalette
}

/** 某线路在该点处的切线方向（单位向量，渲染路径上从该点指向前后相邻 formal 顶点的方向；缺侧省略） */
export interface StaTangent {
    prev?: Coord
    next?: Coord
}

export interface StaRelatedLineInfo {
    id: number
    /** 主线 id（支线指向主线；主线无此字段）。线路族判定与主线查找用 */
    parent?: number
    type: LineType
    locked: boolean
    /** 线宽倍率（line.width，缺省按 1）；实际渲染线宽 = palette.lineWidth × (width || 1) */
    width?: number
    /** 线路简称（Line.nameShort）；仅自定义车站样式消费，内置样式不使用 */
    nameShort?: string
    /** 本点在该线路上的车站编号（pt.staNumberPerLine[lineId]）；仅自定义车站样式消费 */
    staNumber?: string
    /** 本点在该线路上的运行方向；undefined/none=无方向，forward=沿点索引增大方向，reverse=反向 */
    runningDir?: ControlPointRunningDir
    /** 惰性计算（formal 点查找），样式不读取时零开销 */
    readonly tangent?: StaTangent
    color: {
        /** 签名时刻、未淡化状态下的基础色快照（colorPre 已解析），供脚本计算/混色 */
        base: string
        /** 渲染用引用，回放时逐帧解析 */
        ref: ColorRef
    }
}

/** 逐点信息（每个控制点一份） */
export interface StaPointInfo {
    id: number
    pos: Coord
    dir: ControlPointDir
    free: boolean
    sta: ControlPointSta
    /** = getLinesDecidedPtSize */
    size: number
    relatedLines: StaRelatedLineInfo[]
    active: boolean
    /**
     * 画布尺寸 [宽, 高]（save.cvsSize，宿主收集时填入）：样式可据此自行剔除画布外
     * 的点（如 return 'none'），配合 meta.noStaName 连站名一起隐藏；缺省 = 宿主未
     * 提供（不参与剔除）。变化进录制与 meta 签名，自动失效重录
     */
    cvsSize?: Coord
    /** 主站名（pt.name 原样）；未设置时缺省。供样式自绘站名配合 meta.noStaName 使用 */
    name?: string
    /** 副站名（pt.nameS 原样）；未设置时缺省 */
    nameS?: string
    /** 站名相对位置（pt.nameP 原样）；未设置（自动定位）时缺省 */
    nameP?: Coord
    /**
     * 站名法向（惰性计算，依赖 relatedLines 切线的 formal 点查找，样式不读取时零开销）：
     * nameP 归一化后吸附到最近的"垂直于线路方向"单位向量——如线路方向向右
     * （tangent [1,0]）、nameP 为 [2,3]，则 nameNormal 为 [0,1]。
     * 线路方向取族内主线（无 parent 者，缺省取首条，同 default 取色逻辑的主线查找）的
     * prev/next 切线，每侧各产生一对垂直候选（±perp），取与归一化 nameP 点积最大者；
     * 主线无可用切线时按 relatedLines 顺序退到下一有切线的线。
     * nameP 缺省/零向量、或全部线路无切线时缺省。供"站名始终画在线路某一侧"类样式使用
     */
    readonly nameNormal?: Coord
    /**
     * 是否属于某个真实渲染团（staClusterStore.getStaClusters 的成员；点链接产生的
     * 伪集群/链接团端点不算）。false/未聚团时缺省（不进 stamp）。
     * 团成员的点级绘制与宿主站名渲染通常要特殊处理（如交给 drawCluster 统一画），
     * 故团内点跳过点级站名类逻辑时可据此外观区分
     */
    inCluster?: boolean
    /**
     * 是否属于点链接生成的团级渲染单元（非 dot 点链接的端点：不属于真实渲染团的
     * 成为单点"伪集群"，cluster 型链接的端点组成为"链接团"，两者都由 drawCluster
     * 渲染，见 clusterCvsWorker.buildAllPolys）。false/非链接端点时缺省。
     * 与 inCluster 互补：后者仅覆盖真实渲染团。点级站名类逻辑（meta.noStaName、
     * drawPoint 的站名自绘等）若已交给 drawCluster 统一处理，应同时看这两个标记
     */
    inLinkCluster?: boolean
    /**
     * 车站样式参数的单元级**原始覆盖记录**（2026-11；2026-11-10 批次 A2 起为分层
     * 预合并值："点覆盖 ?? 归属线路 ?? 归属线路组"逐键合并的一张表，见
     * cascade.mergeLeveledStaStyleParams 与 docs/diy-sta-style/leveled-chains.md
     * §9.4）：未按声明过滤、未合并全局值/默认值——脚本收到的是决议后的 params
     * 参数，本字段供"团级自行聚合成员参数"等进阶用法（drawCluster 的 params
     * 只有全局决议值）。进录制与 meta 签名，变化自动失效重录
     */
    styleParams?: StyleParamValues
}

/** 逐 cluster 信息（每个渲染团一份） */
export interface StaClusterInfo {
    pts: StaPointInfo[]
    /**
     * 画布尺寸 [宽, 高]（save.cvsSize，宿主收集时填入）：语义同 StaPointInfo.cvsSize，
     * 供团级自行剔除画布外的团；成员点的 cvsSize 与其一致
     */
    cvsSize?: Coord
    /** 团轮廓多边形顶点，宿主按 clustersToPolys 规则算好（文档开放问题 2 已拍板） */
    outline: Coord[]
    maxStaSize: number
    isFromLink: boolean
    /** 成员点包围盒 [minX, minY, maxX, maxY]（成员点 pos 的 min/max，不含 staSize 外扩） */
    bbox: [number, number, number, number]
    /** 几何退化（全部点重合，outline 不可用）；退化形态的画法由样式负责 */
    ill: boolean
}

/** 逐 pointLink 信息（每条点连接一份；2026-10-23 随 drawLink 输入面落地） */
export interface StaLinkInfo {
    /** 端点 id（[端0, 端1]，存档顺序；稳定身份标识供宿主缓存 key，不进签名） */
    endIds: [number, number]
    /** 端点坐标（渲染时刻 pos 快照，进签名） */
    pts: [Coord, Coord]
    /**
     * 连接类型（ControlPointLinkType 同值）：fat=粗换乘通道/thin=细连接线/
     * dot、dotCover=点状（端点收缩+虚线）/cluster=链接团（虚线本体由本接口绘制，
     * 团的轮廓与 linkMark 另走 drawCluster）
     */
    type: ControlPointLinkType
    /** 尺寸倍率 = 两端"所属团内最大 ptSize"的较小值（同宿主原渲染语义） */
    sizeRatio: number
    /** 端点是否 sta 类型（dot/dotCover/cluster 的端点收缩语义用） */
    staEnds: [boolean, boolean]
    /** 各端点"所属团内最大 ptSize"（收缩按各端自身尺寸，未必等于 sizeRatio） */
    endSizes: [number, number]
    /** 任一端点为 active（拖动中）：不进 stamp，当帧 default 兜底且不积累录制请求 */
    active: boolean
}

/** 链接三槽画布：与团级分层协议一致（链接渲染本就分 carpet/body/core 三层 pass） */
export interface StaLinkLayeredCanvas {
    carpet: StaCanvas
    body: StaCanvas
    core: StaCanvas
}

/**
 * 车站团+连线与"线路+车站"的叠放次序（样式级静态声明，帧全局）：
 * 'over'（缺省，现状）= 团+连线盖在线路+车站之上；'under' = 团+连线垫在其下。
 * 沙箱样式在 register 的样式对象上声明，经 styleMeta 握手传达；
 * 样式链取链上第一个声明者的值（链语义见 README §4.1）
 */
export type StaClusterZOrder = 'over' | 'under'

/** 样式反向契约：命中与剔除信息无法从录制推导，独立声明 */
export interface StaMeta {
    hitRadius?: number
    omitPadding?: number
    nameSize?: number
    /**
     * 要求宿主不渲染本单元站名（true 时 staNameCvsWorker 跳过该点站名——含
     * FOB 糊弄块与引线，并按"无站名"语义清除已登记的命中包围盒）。供样式
     * 自绘站名（StaCanvas fillText/strokeText + info.name/nameS）时使用；
     * 宿主按点级 info 询问 meta（团成员与未聚类点同一判定）
     */
    noStaName?: boolean
    /**
     * 要求宿主不渲染本单元站名引导线（2026-10-31）：true 时 staNameCvsWorker
     * 的 drawLeader 判定前置否决，编辑器与导出均不画（不同于 noStaName 的
     * 编辑器 0.4 半透明：引导线非编辑抓手，站名文字仍在、可定位/拖动）。
     * 与 ControlPoint.noLeader 三态正交——用户设置维持原判定，样式声明只能
     * suppress、不能强制画，两者任一为"无"即不画。供样式自绘引导线
     * （drawPoint + info.nameP，注意点层层级）时去除宿主引线
     */
    noLeader?: boolean
}

/** 槽位协议：链接层插在 carpet/body/core 槽位之间，槽位语义不可变 */
export interface StaClusterLayeredCanvas {
    carpet: StaCanvas
    body: StaCanvas
    core: StaCanvas
    /** isFromLink 的团的附加标记槽（随 core 同 pass 回放） */
    linkMark?: StaCanvas
    /**
     * 顶层标记槽（2026-10-31）：在链接 core 之后回放（链接 core 之上、站名之下），
     * 无交错语义、恒居"团+链接"块顶部，专放须压过连线的顶层标记——default 的
     * 运行方向箭头绘于此处（2026-10-31 前在 core 槽，会被链接 core 盖住）。
     * 旧样式不画 = 空 = 委托 default，自动获得该修复
     */
    top: StaCanvas
}

export interface StationStyle {
    id: string
    displayName: string
    /**
     * 每个点一份录制，签名变化时批量调用。
     * 【遍历语义】宿主点级渲染遍历存档全部控制点（pointCvsWorker.renderAllPoints，
     * 仅按视口/FOB 剔除）：团成员与链接端点（info.inCluster/inLinkCluster）的
     * drawPoint 照常会被调用，标记本身不会替样式跳过点级绘制。交给 drawCluster
     * 统一画的样式必须自行抑制（如 return 'none'），否则与团级绘制叠加双重渲染
     */
    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext): void
    /** 每个团一份录制（三槽），签名变化时批量调用 */
    drawCluster(info: StaClusterInfo, ctx: StaClusterLayeredCanvas, frame: StaRenderFrameContext): void
    /**
     * 每条 pointLink 一份录制（三槽），签名变化时批量调用。可选——脚本不提供或
     * 某槽一笔不画即委托宿主默认绘制（空=默认，同点/团语义）；宿主默认实现为
     * defaultStaStyle.drawLink（原 pointLinkCvsWorker.renderLink 的逐行移植）。
     * 颜色取 frame.palette：bg=carpet 挖空/exchange=body 描边/staFill=core 填充
     */
    drawLink?(info: StaLinkInfo, layers: StaLinkLayeredCanvas, frame: StaRenderFrameContext): void
    meta(info: StaPointInfo | StaClusterInfo): StaMeta
    /**
     * 车站团+连线的叠放次序（可选静态声明，2026-10-27）：'under' 时主画布把
     * 团+连线（三槽交错不变）整体垫到"线路+车站"之下；缺省/'over' 维持现状盖顶。
     * 帧全局语义，不随 meta()/录制变化；样式链取链上第一个声明者的值
     */
    readonly clusterZOrder?: StaClusterZOrder
    /**
     * 录制内容版本号（仅异步样式需要）：沙箱样式的录制结果异步到达，
     * 到达时递增本字段，宿主将其并入录制指纹以触发重录（文档 4.3）。
     * 内置样式恒定产出，无需提供。
     */
    readonly recVersion?: number
    /**
     * 样式声明的参数列表（可选，2026-11，docs/diy-style-params/README.md）：
     * 沙箱样式在 register 对象上声明、经 styleMeta 握手传达并校验后挂在此处，
     * 供参数编辑 UI 生成表单、供宿主决议生效值（全局 config × 单元级覆盖 ×
     * 声明默认值，recordCanvas/params.ts 的 resolveStyleParams）。
     * 未声明（内置样式/旧脚本）= 无参数，行为不变
     */
    readonly paramDecls?: readonly StyleParamDecl[]
}
