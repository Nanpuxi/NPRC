// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ConfigInSave, StaNameCarpetConfig, StaStyleScope, StaStyleSpread } from "./config";
import { Coord, SgnNumber } from "./coord";

export interface Save{
    // ⚠️ 新增、重命名、删除字段（含各元素类型）后，必须同步 save/saveSchema.ts 的字段白名单，
    // 否则会被"修复存档"（saveSanitize.ts）当作异常字段清除
    idIncre: number //所有元素共用的唯一id新建时从此处取，取一个之后其自增1（初始为1）
    points: ControlPoint[]
    pointLinks?: ControlPointLink[]
    lines: Line[]
    lineStyles?: LineStyle[]
    lineGroups?: LineGroup[]
    // ⚠️ 新增 slice 类型后，必须在"规范化"相关逻辑中补充（如 saveNormalize.ts、sliceResolver.ts 等）
    styleSlices?: StyleSlice[]
    timeSlices?: TimeSlice[]
    textTags: TextTag[]
    textTagIcons?: TextTagIcon[]
    staStyles?: StaStyleResource[]
    tagStyles?: TagStyleResource[]
    customTools?: CustomToolResource[]
    patterns?: Pattern[]
    dataSources?: DataSource[]
    selectionGroups?: SelectionGroup[]
    cvsSize: Coord
    config: ConfigInSave
    meta: SaveMetaData
}


export enum ControlPointDir{
    vertical = 0,
    incline = 1
}
export enum ControlPointSta{
    plain = 0,
    sta = 1
}
export enum ControlPointRunningDir{
    none = 0,
    forward = 1,
    reverse = 2
}
export interface ControlPoint{
    id:number
    pos:Coord
    dir:ControlPointDir
    sta:ControlPointSta
    /** 按线路的运行方向（key 为线路 id）；undefined/none=无方向，forward=沿点索引增大方向，reverse=反向 */
    runningDirPerLine?:Record<number, ControlPointRunningDir>
    /** 按线路的车站编号（key 为线路 id，如"01""A-3"）；同站属于多条线路时可分别设置；仅用于自定义车站样式渲染，内置样式不使用 */
    staNumberPerLine?:Record<number, string>
    /** 按线路的"自动生成车站编号时跳过本站"（key 为线路 id）：跳过的站不赋值也不占序号 */
    staNumberSkipPerLine?:Record<number, boolean>
    name?:string
    nameS?:string
    /** 拼音转换预设名（Config.pinyinConvertPresets）；undefined=使用存档默认设置，null=不转换 */
    pinyinConvertPreset?:string|null
    nameP?:Coord
    nameSize?:number
    /** 副站名尺寸；0/undefined 时跟随上级（cluster→线路推导），全部未设置时跟随 nameSize */
    nameSSize?:number
    /** 站名旋转角度（弧度，逆时针为正，与 canvas rotate 一致；undefined 按 0 处理） */
    nameAngle?:number
    /** 主站名横向缩放倍率（绕站名锚点，在文字自身坐标系内，与 nameSize 相乘生效；undefined 按 1 处理） */
    nameScaleX?:number
    /** 主站名纵向缩放倍率 */
    nameScaleY?:number
    /** 副站名横向缩放倍率；未设置时跟随 nameScaleX，nameScaleX 也未设置时按 1 处理 */
    nameSScaleX?:number
    /** 副站名纵向缩放倍率；未设置时跟随 nameScaleY，nameScaleY 也未设置时按 1 处理 */
    nameSScaleY?:number
    anchorX?:SgnNumber
    anchorY?:SgnNumber
    /** 站名“地毯”（描边基底）设置；各字段 undefined 时回退到全局配置 config.staNameCarpet */
    nameCarpet?:StaNameCarpetConfig
    noLeader?:boolean
    free?:boolean
    /** 不参与车站团：置为 true 时本点（即使 sta）不加入任何 cluster，也不与其他点贴合 */
    noCluster?:boolean
    /**
     * 车站样式参数的单元级覆盖（参数名 → 值，2026-11，见 docs/diy-style-params/README.md）：
     * 覆盖当前样式链上声明了同名参数（scope 允许单元级）的样式的全局值/默认值；
     * 键不按样式隔离（同名参数共享覆盖，类比 CSS 自定义属性）。仅对点级绘制/meta
     * 生效，团/链接绘制只看全局值。值为 JSON 标量
     * （= recordCanvas/params.ts 的 StyleParamValues；为避免 save → cvs 层依赖此处内联）
     */
    staStyleParams?:Record<string, number | boolean | string>
    /**
     * 点级车站样式链（注册表 key 列表，2026-11-09，docs/diy-sta-style/leveled-chains.md）：
     * 优先级高于所属线路/线路组/全局链（Config.staStyleChain）；语义同全局链——
     * 靠前优先接管，未认领（defer/作用域未勾选）顺延上级，链尾内置 default 兜底
     */
    staStyleChain?:string[]
    /** 点级链各样式的单元类别作用域：语义同 Config.staStyleChainScopes（缺省 = 全部勾选） */
    staStyleChainScopes?:Record<string, StaStyleScope>
    /** 点级链各样式的传染性：语义同 Config.staStyleChainSpread（缺省 'off' 不落库） */
    staStyleChainSpread?:Record<string, StaStyleSpread>
    /** 按线路的转角半径配置（key 为线路 id）：同站属于多条线路时可分别设置；undefined=该项跟随全局，0=直角 */
    turnRadiusPerLine?:Record<number, PtTurnRadiusEntry>
}

/** 某条线路中紧邻本点的至多三个拐角的转角半径配置（最终绘制值，不再做线宽倍率/justify/45° 折算；undefined=该项跟随全局，0=直角） */
export interface PtTurnRadiusEntry{
    /** 本点作为拐角顶点时的圆角 */
    corner?:number
    /** 本点作为段首时，所在段内紧邻本点的衍生拐点 */
    segHead?:number
    /** 本点作为段尾时，所在段内紧邻本点的衍生拐点 */
    segTail?:number
}

export enum ControlPointLinkType{
    fat = 0,
    thin = 1,
    dot = 2, 
    dotCover = 3,
    cluster = 4
}
export interface ControlPointLink{
    pts:[number, number]
    type:ControlPointLinkType
}

export enum ColorPreset{
    none = 0,
    area = 1,
    water = 2,
    greenland = 3,
    island = 4
}
export enum LineType{
    common = 0,
    terrain = 1
}
export interface Line{
    id:number
    /**
     * 线路经过的点ID序列，按线路走向顺序排列。
     *
     * ⚠️ **不能随意交换头尾！** 点的顺序决定了线路的绘制方向、
     * 站点排列顺序以及 Slice 端点的解析结果（见 {@link resolveSliceEndpoints}）。
     * 环线允许头尾相同（pts[0] === pts[last]）。
     */
    pts:number[]
    name:string
    nameSub:string
    /** 线路简称（如"1号线"的"1"）；仅用于自定义车站样式渲染，内置样式不使用 */
    nameShort?:string
    color:string
    colorPre?:ColorPreset
    group?:number
    width?:number
    ptNameSize?:number
    /** 副站名尺寸；0/undefined 时跟随上级（线宽映射→最终跟随 ptNameSize 链路） */
    ptNameSSize?:number
    ptNameSnapSize?:number
    ptSize?:number
    ptSnapSize?:number
    type:LineType
    isFilled?:boolean
    style?:number
    tagTextColor?:string
    zIndex?:number
    parent?:number
    /** 支线渐变色设置（仅对 parent 非空的普通线路有意义）；存在即启用 */
    gradient?:LineGradient
    isFake?:boolean
    /** 底层“白边”（carpet）开关；undefined=跟随全局配置 config.lineCarpet */
    carpet?:boolean
    /** 白边额外加宽像素；undefined=跟随全局配置 config.lineCarpetWiden */
    carpetWidth?:number
    /** 白边不透明度；undefined=跟随全局配置 config.lineCarpetOpacity */
    carpetOpacity?:number
    /**
     * 地形平滑关闭方式（仅地形线路有意义）；undefined=默认（跟随全局开启）
     * offIfAll：仅当交汇处所有地形线路都以此方式关闭时，该交汇处才关闭平滑
     * offIfAny：交汇处任一地形线路以此方式关闭，该交汇处即关闭平滑
     */
    terrainSmooth?:'offIfAll'|'offIfAny'
    time?: LineTimeInfo
    cap?: CanvasLineCap
    /**
     * 锁定：锁定的线路自身及其点不参与点击检测（无法选中）。
     * 一个点同时属于多条线路时，必须所有线路都锁定才会被跳过。
     */
    locked?: boolean
    /**
     * 线路级车站样式链（2026-11-09，docs/diy-sta-style/leveled-chains.md）：
     * 优先级低于点级、高于线路组/全局；语义同 ControlPoint.staStyleChain。
     * 点属于多条线路时由 staStylePriority 竞争决定归属哪条线路的链（族内主线为代表）
     */
    staStyleChain?:string[]
    /** 线路级链各样式的单元类别作用域：语义同 Config.staStyleChainScopes */
    staStyleChainScopes?:Record<string, StaStyleScope>
    /** 线路级链各样式的传染性：语义同 Config.staStyleChainSpread */
    staStyleChainSpread?:Record<string, StaStyleSpread>
    /**
     * 线路级链的竞争优先级：同一点/团/链接属于多条线路时，线路级归属取设链线路中
     * 本值最大者；并列/缺省按族内主线优先、存档 lines 顺序兜底。只做同级 tiebreaker，
     * 不改变"点 > 线 > 组 > 全局"的级联顺序。语义类比 zIndex
     */
    staStylePriority?:number
    /**
     * 线路级车站样式参数值（参数名 → 值，2026-11-10 批次 A2，同文档 §9.4）：
     * 键控方式与点级一致（按参数名、作用于当前认领样式）；决议按
     * "点覆盖 ?? 归属线路 ?? 归属线路组 ?? 全局 ?? 声明默认"逐键回退——本层在
     * collect 时预合并进单元值（点属于多条线路时归属按 staStylePriority 竞争，
     * 候选 = 设了本字段的族内主线，与链归属同一规则）。支线本字段不生效
     * （代表线路恒为族内主线，同支线链规则）。链接绘制不看本字段（只看全局值）
     */
    staStyleParams?:Record<string, number | boolean | string>
    /**
     * 线路级文字标签样式链（2026-11-29，docs/diy-tag-style/README.md 级联小节）：
     * 仅对 forId 指向本线路（或其族主线）的标签生效；优先级高于线路组/全局链
     * （Config.tagStyleChain），语义同全局链——靠前优先接管，未认领（defer/空录制）
     * 顺延上级，链尾内置 default 兜底。支线本字段不生效（跟随主线，同 staStyleChain 规则）
     */
    tagStyleChain?:string[]
    /**
     * 线路级文字标签样式参数值（2026-11-29，语义同 Line.staStyleParams 的参数分层）：
     * 决议顺序"标签覆盖 ?? 归属线路 ?? 归属线路组 ?? 全局 ?? 声明默认"逐键回退；
     * 与 tagStyleChain 正交——设参数不设链同样生效（参数按名作用于当前认领样式）。
     * 支线本字段不生效（跟随主线，同 tagStyleChain 规则）
     */
    tagStyleParams?:Record<string, number | boolean | string>
}
export interface LineTimeInfo{
    propose?: number
    construct?: number
    open?: number
    suspend?: [number, number][]
    abandon?: number
}
/**
 * 支线渐变色设置。
 * 主颜色即支线自身 color（跟随主线同步），不另设字段；
 * 渐变轴角度与范围不设置（undefined）时按自动语义解析（见 lineGradient.ts）。
 */
export interface LineGradient{
    /** 目标颜色；undefined/null = 自动（从末端所接线路获取） */
    targetColor?: string | null
    /**
     * 目标颜色来源线路 id（"指定线路"模式）；设置时优先于 targetColor。
     * 指向的线路不存在时回退自动模式
     */
    targetLine?: number | null
    /**
     * 渐变轴角度（弧度，逆时针为正，与 canvas rotate 一致）；
     * undefined = 自动（两端点连线方向，目标色位于连接端一侧）
     */
    angle?: number
    /** 渐变作用范围：沿渐变轴的比例 [起, 止]，0..1；undefined = 自动 */
    range?: [number, number]
    /** 翻转方向：在解析结果的基础上交换两端颜色（轴与范围不动，过渡区位置不变） */
    flipped?: boolean
}
export interface LineStyle{
    id:number
    name?:string
    noBase?: boolean
    layers:{
        color?:string
        colorMode?:'fixed'|'line'|'bg' //undefined默认为fixed
        width?:number
        opacity?:number
        dash?:string
        cap?:CanvasLineCap,
        pattern?:number
        /** 嵌入的完整 pattern（跨存档分享样式时随样式携带，渲染优先于 pattern id） */
        patternEmbedded?:Pattern
    }[]
}
export interface LineGroup{
    id:number
    name?:string
    lineType:LineType
    /**
     * 线路组级车站样式链（2026-11-09，docs/diy-sta-style/leveled-chains.md）：
     * 优先级低于线路级、高于全局；语义同 ControlPoint.staStyleChain。
     * 点属于多个组的线路时由 staStylePriority 竞争决定归属哪个组的链
     */
    staStyleChain?:string[]
    /** 组级链各样式的单元类别作用域：语义同 Config.staStyleChainScopes */
    staStyleChainScopes?:Record<string, StaStyleScope>
    /** 组级链各样式的传染性：语义同 Config.staStyleChainSpread */
    staStyleChainSpread?:Record<string, StaStyleSpread>
    /** 组级链的竞争优先级：语义同 Line.staStylePriority（并列按 save.lineGroups 顺序兜底） */
    staStylePriority?:number
    /**
     * 线路组级车站样式参数值（2026-11-10 批次 A2）：语义同 Line.staStyleParams，
     * 层级低于线路级（决议顺序：点 ?? 线 ?? 组 ?? 全局 ?? 默认）；
     * 点属于多个组的线路时归属按 staStylePriority 竞争（候选 = 设了本字段的组）
     */
    staStyleParams?:Record<string, number | boolean | string>
    /**
     * 线路组级文字标签样式链（2026-11-29，docs/diy-tag-style/README.md 级联小节）：
     * 仅对 forId 标签生效（forId 线路所属组的链）；优先级低于线路级、高于全局链。
     * 语义同 Line.tagStyleChain
     */
    tagStyleChain?:string[]
    /**
     * 线路组级文字标签样式参数值（2026-11-29）：语义同 Line.tagStyleParams，
     * 层级低于线路级（决议顺序：标签 ?? 线 ?? 组 ?? 全局 ?? 默认）
     */
    tagStyleParams?:Record<string, number | boolean | string>
}

export enum FormalRotation{
    horizontal = 0,
    left135 = -3,
    left90 = -2,
    left45 = -1,
    right45 = 1,
    right90 = 2,
    right135 = 3,
    right180 = 4
}
export interface TextTag{
    id:number
    pos:Coord
    forId?:number
    text?:string
    textS?:string
    /** 拼音转换预设名（Config.pinyinConvertPresets）；undefined=使用存档默认设置，null=不转换 */
    pinyinConvertPreset?:string|null
    textOp?:TextOptions
    textSOp?:TextOptions
    padding?:number
    textAlign?:SgnNumber|null //undefined表示“使用全局设置”，null表示“跟随anchorX”
    width?:number
    anchorX?:SgnNumber
    anchorY?:SgnNumber
    dropCap?:boolean
    dropCapLength?:number
    icon?:number
    /** 本标签的图标宽度覆盖；undefined=使用图标资源的全局宽度（TextTagIcon.width，缺省 50，下限 10） */
    iconWidth?:number
    opacity?:number
    /** 旋转角度（弧度，逆时针为正，与 canvas rotate 一致；undefined 按 0 处理） */
    angle?:number
    carpet?:boolean
    /** 白边宽度倍率；undefined=跟随全局配置 config.textTagCarpetWidth */
    carpetWidth?:number
    /** 白边不透明度倍率；undefined=跟随全局配置 config.textTagCarpetOpacity */
    carpetOpacity?:number
    sunken?:boolean
    /** 显示层级（同一“置底/非置底”分组内，高层级盖住低层级；undefined 按 0 处理） */
    zIndex?:number
    /**
     * 标签级文字标签样式链（2026-12-07，docs/diy-tag-style/README.md 级联小节）：
     * 本标签自己的样式链，优先级高于线路/线路组/全局链，语义同
     * Line.tagStyleChain；直接作用于本标签，不受支线跟随主线规则影响。
     * 与 tagStyleParams 正交
     */
    tagStyleChain?:string[]
    /**
     * 文字标签样式参数的单元级覆盖（参数名 → 值，2026-11，见
     * docs/diy-style-params/README.md）：覆盖当前标签样式链上声明了同名参数
     * （scope 允许单元级）的样式的全局值/默认值；键不按样式隔离。
     * 值为 JSON 标量（= recordCanvas/params.ts 的 StyleParamValues；
     * 为避免 save → cvs 层依赖此处内联）
     */
    tagStyleParams?:Record<string, number | boolean | string>
    //rot?:FormalRotation
}
export interface TextOptions{
    size:number
    color:string
    font?: string,
    weight?: string,
    style?: string,
}
export interface TextTagIcon{
    id:number,
    name?:string,
    url?:string,
    width?:number
}

/**
 * 自定义车站样式脚本资源（嵌入存档；见 docs/resources/StaStyle变为资源.md）。
 * 元数据字段（copyrightOwner/license/caveats/summary/description）随条目进出
 * dataSource 合并与上传 JSON 包装，均为可选；UI 暂未消费。
 */
export interface StaStyleResource{
    id:number,
    name?:string,
    code:string,
    /** 版权所有者 */
    copyrightOwner?:string,
    /** 许可证表达式（如 SPDX 表达式 "AGPL-3.0-only"、"CC-BY-SA-4.0"） */
    license?:string,
    /** 注意事项：什么场景下效果不佳、应避免如何使用 */
    caveats?:string,
    /** 简短描述（列表/卡片等处的一行摘要） */
    summary?:string,
    /** 完整描述 */
    description?:string
}

/**
 * 自定义工具资源**引用**（2026-11-18 拍板改型：像 icon 那样代码本体不入存档，
 * 见 docs/diy-custom-tool/README.md 开头状态块/§2.5）。save 只存
 * `{id, name, url}` 轻量引用（对齐 TextTagIcon 的引用形态）；编辑器加载时按
 * url 动态拉取工具 JSON（[{name, code, ...元数据}]）并建沙箱。因此：
 * - 协作/存档 diff 不再传输可执行代码（安全面收窄到账户 UserFile/固定链接）；
 * - 离线或链接失效时该工具加载失败（errored，值仍保留在 config.customToolParams）；
 * - 硬切断：改型前内嵌 code 的条目形态不再兼容（本功能未上线，无存量迁移）。
 * UI 设置的参数值不落本条目——存 config.customToolParams（注册表 key → 值）。
 */
export interface CustomToolResource{
    id:number,
    name?:string,
    /** 工具 JSON 的固定链接（UserFile 固定链接/dataSource 地址） */
    url:string,
}

/**
 * 自定义文本标签样式脚本资源（嵌入存档；见 docs/diy-tag-style）。
 * 与 StaStyleResource 同构；元数据字段随条目进出 dataSource 合并与上传 JSON 包装。
 */
export interface TagStyleResource{
    id:number,
    name?:string,
    code:string,
    /** 版权所有者 */
    copyrightOwner?:string,
    /** 许可证表达式（如 SPDX 表达式 "AGPL-3.0-only"、"CC-BY-SA-4.0"） */
    license?:string,
    /** 注意事项：什么场景下效果不佳、应避免如何使用 */
    caveats?:string,
    /** 简短描述（列表/卡片等处的一行摘要） */
    summary?:string,
    /** 完整描述 */
    description?:string
}

export interface Pattern{
    id: number
    name?: string
    width: number
    height: number
    grid?: {
        width: number
        color?: string
        opacity?: number
        horizontal?: boolean
        vertical?: boolean
        // rise：左下往右上，fall：左上往右下
        // arctan(0.5)约为27度，arctan(2)约为63度，你懂我的意思吧？
        rise27?: boolean
        rise45?: boolean
        rise63?: boolean
        fall27?: boolean
        fall45?: boolean
        fall63?: boolean
    }
}

/**
 * 线路片段的基接口。
 *
 * ## 端点语义约定
 * - `fromPt` 和 `toPt` 存储的是点ID，但**不代表唯一位置**
 * - 实际位置由 {@link resolveSliceEndpoints} 根据线路点序列解析
 * - 解析规则：
 *   1. fromIdx 必须 < toIdx（若用户选反，自动交换）
 *   2. from === to 的片段被禁止
 *   3. from 和 to 不能同时为奇异点（在线路中出现多次的点）
 *   4. 若一端为奇异点：非奇异端固定，奇异端按"最近"原则定向寻找
 *      - from 非奇异 → to（奇异）向右找最近的 from
 *      - to 非奇异 → from（奇异）向左找最近的 to
 *
 * ## 稳定性
 * 除"新增/去除奇异点"外，线路的普通编辑（插入/删除其他点）不会改变片段范围。
 *
 * @see resolveSliceEndpoints 完整解析逻辑
 */
export interface LineSliceBase {
    id: number
    line: number
    /** 起始点Id（解析规则见接口文档） */
    fromPt: number
    /** 结束点Id（解析规则见接口文档） */
    toPt: number
}

export interface StyleSlice extends LineSliceBase {
    style: number
}

export interface TimeSlice extends LineSliceBase {
    time: LineTimeInfo
}

/** Slice 种类标识 */
export type SliceKind = 'time' | 'style'

/** 任意一种 Slice 的联合类型 */
export type AnySlice = TimeSlice | StyleSlice

export interface DataSource{
    id: number
    name?: string
    url: string
    type: 'lineStyles'|'textTagIcons'|'patterns'|'colorSets'|'staStyles'|'tagStyles'|'customTools'
    autoUpdate?: boolean
    overwriteSameName?: boolean
}

/** 选区组：一次多选结果的持久化，只存 id，解析时分别走 getPtById / getTextTagById */
export interface SelectionGroup{
    id: number
    name?: string
    ptIds: number[]
    tagIds: number[]
}

export interface SaveMetaData{
    lineStylesVersion?: number,
    textTagIconsVersion?: number,
    patternsVersion?: number,
    dataSourcesVersion?: number,
    /** 是否启用聊天功能 */
    chatEnabled?: boolean,
    /** 是否启用多人协作功能（仅启用时才会加入该存档的协作房间） */
    collabEnabled?: boolean,
    autoUpdateCloudSvg?: {
        enabled?: boolean
    }
}

export function saveStaCount(save:Save){
    let staCount = 0
    for(let s of save.points){
        if(s.sta === ControlPointSta.sta)
            staCount+=1
    }
    return staCount
}
export function saveLineCount(save:Save){
    let lineCount = 0
    for(let line of save.lines){
        if(line.type === LineType.common && !line.parent && !line.isFake)
            lineCount+=1
    }
    return lineCount
}