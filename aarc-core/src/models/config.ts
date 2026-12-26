// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { SgnNumber } from "./coord"

/**
 * 存档配置  
 * 约定：所有字段必填，不能可选，由 configDefault 来兜底
 * 必拥有所有字段的 configDefault 将被用来检查是否有多余字段
 *
 * ⚠️ 新增、重命名、删除字段后，必须同步 save/saveSchema.ts 的字段白名单，
 * 否则会被"修复存档"（saveSanitize.ts）当作异常字段清除
 */
export interface Config{
    bgColor: string,
    bgRefImage: BgRefImageConfig,

    lineWidth: number,
    lineCarpetWiden: number,
    lineCarpet: boolean,
    lineCarpetOpacity: number,
    /** 地形线路衔接/交叉处的圆滑过渡（圆角衔接）开关 */
    terrainSmooth: boolean,
    /** 地形平滑白边开关 */
    terrainSmoothCarpet: boolean,
    /** 地形平滑白边额外加宽像素 */
    terrainSmoothCarpetWiden: number,
    /** 地形平滑白边不透明度 */
    terrainSmoothCarpetOpacity: number,
    /** 线路转弯圆角半径基础值（90° 弯，单位 px；45°/135° 再按 lineTurn45Ratio 折算） */
    lineTurnAreaRadius: number,
    /** 45°（锐角）圆角半径倍率：半径 = 基础值 × 本值；非正数/非有限数回退内置默认 */
    lineTurn45Ratio: number,
    /** 135°（钝角）圆角半径倍率：半径 = 基础值 × 本值；非正数/非有限数回退内置默认 */
    lineTurn135Ratio: number,
    lineWidthMapped: LineWidthMappedConfig
    lineExtensionHandleLengthVert: string,
    lineExtensionHandleLengthInc: string,

    ptBareSize: number,
    ptBareLineWidth: number,
    ptBareLineColor: string,
    ptBareLineColorSelected: string,
    ptStaSize: number,
    ptStaLineWidth: number,
    ptStaFillColor: string,
    ptStaExchangeLineColor: string,
    /**
     * 有序样式链（注册表 id 列表）：靠前的样式优先接管渲染，某单元（点/团的槽/
     * 链接的槽）返回空录制/defer 时沿链下传，链尾由内置 default 兜底；显式 none
     * 截断链。空数组 = 全部由内置 default 绘制。2026-10-23
     */
    staStyleChain: string[],
    /**
     * 链上各车站样式的单元类别作用域（样式注册表 id → 类别开关，2026-11-04）：
     * 取消勾选（false）的类别，该样式不再认领对应单元，按 defer 语义顺延给链上
     * 下一样式（绘制与 meta 一并顺延）；缺省/缺项 = 全部勾选。类别口径见
     * cvs/staStyle/scope.ts（团级三类单元与 pointLink 统一归 'cluster'）。
     */
    staStyleChainScopes: Record<string, StaStyleScope>,
    /**
     * 链上各车站样式的传染性（样式注册表 id → 三态，2026-11-09，见
     * docs/diy-sta-style/leveled-chains.md §4.4）：团归属竞争获胜者的接管范围；
     * 缺省 'off'（不传染，仅团自身）。点/线/组级同名字段见 save.ts
     */
    staStyleChainSpread: Record<string, StaStyleSpread>,
    /**
     * 默认分组（未指派线路组的线路所属）的组级车站样式设置（2026-11-11）：
     * 字段语义同 LineGroup 的对应字段（save.ts），作为组级竞争的殿后候选参与
     * 级联——点所属线路中存在未指派组的线路时，默认分组与其他组按 staStylePriority
     * 竞争，并列（同优先级）时排在真实线路组之后。包装与归属见
     * cvs/staStyle/defaultGroup.ts。空对象 = 未设置（完全顺延给全局）
     */
    lineGroupDefault: DefaultLineGroupStyle,
    /**
     * 文字标签样式链（注册表 id 列表）：语义同 staStyleChain——靠前优先接管，
     * defer/空录制沿链下传，链尾内置 default 兜底，显式 none 截断。
     * 空数组 = 全部由内置 default 绘制。2026-10-29（diy-tag-style 批次 C）
     */
    tagStyleChain: string[],
    /**
     * 车站样式参数的全局值（样式注册表 key → 参数名 → 值，2026-11，见
     * docs/diy-style-params/README.md）：样式脚本在 register 对象上静态声明参数，
     * 用户经设置面板按声明改值；单元级覆盖存 ControlPoint.staStyleParams。
     * 生效值 = 单元级覆盖 ?? 全局（本字段） ?? 声明默认值
     * （决议见 models/cvs/recordCanvas/params.ts 的 resolveStyleParams）。
     * 值为 JSON 标量（= recordCanvas/params.ts 的 StyleParamValues 的嵌套；
     * 为避免 save/config → cvs 层依赖此处内联类型）
     */
    staStyleParams: Record<string, Record<string, number | boolean | string>>,
    /** 文字标签样式参数的全局值：语义同 staStyleParams，单元级覆盖存 TextTag.tagStyleParams */
    tagStyleParams: Record<string, Record<string, number | boolean | string>>,
    /**
     * 被禁用的自定义工具的注册表 key 列表（`res:{条目id}`，2026-11-18 批次 D 剩余）：
     * 默认全部工具启用（无兜底概念，禁用列表语义反直觉——见 diy-custom-tool README §8.4）；
     * 在列的工具不加载（注册表/statuses/工具箱区域均不出现），勾选移除即恢复加载。
     */
    customToolDisabled: string[],
    /**
     * 自定义工具的操作值（工具注册表 key → 值，2026-11-18 拍板改型：值随存档持久化）。
     * 值结构 = recordCanvas/toolUi 的 ToolValues（JSON 值：标量 + 结构化列表数组），
     * 此处按 config 层不依赖 cvs 的先例内联为 unknown；读取经 customToolStore.valuesOf
     * 归一化（未知键丢弃/列表截断补默认/类型回落）。UI 改动直接写本 map（响应式）。
     */
    customToolParams: Record<string, Record<string, unknown>>,

    // TODO: 感觉这个应该收敛为统一结构的对象，什么时候闲写个upgrade
    staNameFontSize: number,
    staNameFont: string,
    staNameFontWeight: string,
    staNameFontStyle: string,
    staNameRowHeight: number,
    staNameColor: string,
    staNameSubFontSize: number,
    staNameSubFont: string,
    staNameSubFontWeight: string,
    staNameSubFontStyle: string,
    staNameSubRowHeight: number,
    staNameSubColor: string,
    staNameCarpet: StaNameCarpetConfig,

    gridMainLineColor: string,
    gridSubLineColor: string,

    clickPtThrs: number,
    clickLineThrs: number,

    cursorSize: number,
    cursorLineWidth: number,

    snapOctaClingPtPtDist: number,
    snapOctaClingPtNameDist: number,
    snapOctaRayPtPtThrs: number,
    snapOctaClingPtPtThrs: number,
    snapOctaClingPtNameThrs: number,
    snapOctaRayPtNameThrs: number,
    snapGridThrs: number,
    snapRayAngles: string[],
    snapRayAnglesForFree: string[],
    freePtClusterMode: FreePtClusterMode,

    colorPresetArea: string,
    colorPresetWater :string,
    colorPresetGreenland: string,
    colorPresetIsland: string

    textTagFont: string,
    textTagFontStyle: string,
    textTagFontWeight: string,
    textTagFontSizeBase: number,
    textTagFontColorHex: string,
    textTagRowHeightBase: number,
    textTagSubFont: string,
    textTagSubFontStyle: string,
    textTagSubFontWeight: string,
    textTagSubFontSizeBase: number,
    textTagSubFontColorHex: string,
    textTagSubRowHeightBase: number,
    textTagPlain:TextTagPerTypeGlobalConfig,
    textTagForLine:TextTagPerTypeGlobalConfig,
    textTagCarpet:boolean
    /** 标签白边宽度倍率（实际宽度 = 字号基准×主文字倍率/4×本值） */
    textTagCarpetWidth:number
    /** 标签白边不透明度倍率（叠乘在标签自身不透明度上） */
    textTagCarpetOpacity:number
    textTagForLineDropCap:boolean
    textTagForLineDropCapDetect:'classic'|'loose'
    textTagForTerrain:TextTagPerTypeGlobalConfig

    pinyinConvert:PinyinConvertConfig
    pinyinConvertPresets:PinyinConvertPreset[]

    configVersion:number
}
/**
 * 车站样式链上单个样式的单元类别作用域（2026-11-04，见 Config.staStyleChainScopes）：
 * 全部字段缺省 true（勾选）；显式 false = 该样式不认领此类单元，顺延给链上下一样式
 */
export type StaStyleScope = {
    /** 单线站：未聚团的车站点，所属线路族（parent||id 去重）≤ 1 */
    singleLine?: boolean,
    /** 单点换乘站：未聚团的车站点，所属线路族 ≥ 2 */
    singlePtTransfer?: boolean,
    /** 车站团：团级渲染单元全体（真实团 + 链接端点伪集群 + asIs 链接团）与 pointLink */
    cluster?: boolean,
    /** 车站团成员：真实团成员点的点级绘制 */
    clusterMember?: boolean,
}
/**
 * 车站样式链条目的传染性三态（2026-11-09，docs/diy-sta-style/leveled-chains.md §4.4）：
 * 团归属竞争的获胜者对本团/连通分量内其他单元的接管范围。
 * off（缺省）= 仅团自身；cluster = 团 + 全成员点的点级绘制/meta；
 * link = 沿非 dot 点连接洪泛至整个"团-链接连通分量"
 */
export type StaStyleSpread = 'off' | 'cluster' | 'link'
/**
 * 默认分组的组级车站样式设置（2026-11-11，见 Config.lineGroupDefault）：
 * 字段语义同 LineGroup 的对应字段（save.ts），全部可选、空对象 = 未设置
 */
export interface DefaultLineGroupStyle {
    staStyleChain?: string[],
    staStyleChainScopes?: Record<string, StaStyleScope>,
    staStyleChainSpread?: Record<string, StaStyleSpread>,
    staStylePriority?: number,
    staStyleParams?: Record<string, number | boolean | string>,
    /** 默认分组的组级文字标签样式链（2026-11-29，语义同 LineGroup.tagStyleChain） */
    tagStyleChain?: string[],
    /** 默认分组的组级文字标签样式参数值（2026-11-29，语义同 LineGroup.tagStyleParams） */
    tagStyleParams?: Record<string, number | boolean | string>,
}
export type LineWidthMappedConfig = Record<string, {
    staSize?:number,
    staNameSize?:number,
    /** 副站名尺寸；0/undefined 时跟随上级（最终跟随 staNameSize 链路） */
    staNameSSize?:number,
    staSnapSize?:number,
    staNameSnapSize?:number
}|undefined>
/**
 * free 点（自由区间点）参与 cluster 生成的模式：
 * loose：目前行为，点的实际位置落在对方吸附点位的吸附阈值（snapOctaClingPtPtThrs）内即算入 cluster
 * strict：点的实际位置必须几乎精确落在对方吸附点位上（仅 epsilon 余量）才算入 cluster
 * off：free 点不参与 cluster 生成（任何情况下都不生成）
 */
export type FreePtClusterMode = 'loose' | 'strict' | 'off'
export type BgRefImageConfig = {
    url?: string,
    export?: boolean,
    opacity?: number,
    left?: number,
    right?: number,
    top?: number,
    bottom?: number,
    width?: number,
    height?: number,
}
/**
 * 字段必须保持扁平（只放原始值，不要嵌套对象/数组）：tagStyle/collect.ts 的
 * getTagPalette 用浅拷贝把本类型摊平进沙箱帧 palette（config 是响应式对象），
 * 若新增嵌套字段，浅拷贝会带上内层响应式 Proxy，postMessage 结构化克隆将失败
 * （届时 getTagPalette 需改深拷贝）
 */
export type TextTagPerTypeGlobalConfig = {
    padding?: number,
    fontSize?: number,
    subFontSize?: number,
    textAlign?: SgnNumber,
    anchorX?: SgnNumber,
    anchorY?: SgnNumber,
    width?: number,
    edgeAnchorOutsidePadding?: boolean
}
export type PinyinConvertConfig = {
    rules?:string,
    caseType?:number,
    variantType?:number,
    spaceBetweenChars?:boolean,
    /** 中文段与非中文段之间是否加空格；缺省 true */
    spaceBetweenMixed?:boolean,
    /** 单字ü的写法（PinyinUStyle）；缺省 2（V，绿→lv） */
    uStyle?:number,
    /** 韵母üe的写法（PinyinUStyle）；缺省 0（U，略→lue） */
    ueStyle?:number,
    /** 元音开头的音节前补分隔号（隔音符号），如 西安→Xi'An；缺省 true。仅影响无字间空格的拼接 */
    vowelApostrophe?:boolean
}
/**
 * 具名拼音转换预设。ControlPoint/TextTag 通过 name 引用它；
 * convert 是完全独立的一份设置，不与存档默认 Config.pinyinConvert 做字段级合并。
 */
export type PinyinConvertPreset = {
    name:string
    convert:PinyinConvertConfig
}
/**
 * 站名“地毯”（文字描边基底）配置，ControlPoint.nameCarpet 与全局 Config.staNameCarpet 共用。
 * 各字段为 undefined 时回退到默认行为：
 * width：倍率，默认 1（实际宽度 = staNameFontSize × 站名字号倍率 / 4 × width）
 * color：默认使用 bgColor
 * opacity：默认 0.8
 */
export type StaNameCarpetConfig = {
    width?: number,
    color?: string,
    opacity?: number
}

export type ConfigInSave = Partial<Config>