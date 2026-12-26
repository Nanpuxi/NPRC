// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import type {
    BgRefImageConfig,
    Config,
    DefaultLineGroupStyle,
    PinyinConvertConfig,
    PinyinConvertPreset,
    StaNameCarpetConfig,
    StaStyleScope,
    TextTagPerTypeGlobalConfig,
} from '../config'
import type {
    ControlPoint,
    ControlPointLink,
    CustomToolResource,
    DataSource,
    Line,
    LineGradient,
    LineGroup,
    LineStyle,
    LineTimeInfo,
    Pattern,
    PtTurnRadiusEntry,
    Save,
    SaveMetaData,
    SelectionGroup,
    StaStyleResource,
    StyleSlice,
    TextOptions,
    TextTag,
    TextTagIcon,
    TimeSlice,
} from '../save'

/**
 * 存档字段白名单（运行时 schema），与 save.ts / config.ts 的接口结构一一对应。
 * 供 saveSanitize.ts 的"修复存档"功能使用：不在白名单内的字段会被视为异常字段清除。
 *
 * ⚠️ 与 save.ts / config.ts 的同步义务（双向，且由编译器强制执行）：
 * - 每个 props 节点都用 propsOf<T>() 包裹，T 即对应接口（或索引访问类型，如
 *   Pattern['grid']、LineStyle['layers'][number]）。props 的键被约束为 T 的键的**全集**：
 *   抄错字段名（多出陌生键）或 save.ts 新增/删除字段未同步（少了键）都会直接编译报错；
 *   同步改动后只需在下方补/删对应的 'leaf' 或子节点即可。
 * - 本文件只描述"哪些字段合法"，不校验值类型（值类型的兜底由 normalizeSave 负责）。
 *
 * 节点种类：
 * - 'leaf'：叶子（标量、数组、任意键 Record 的值），不再深入；
 * - { recordOf }：任意键 Record，键不限，值按给定 schema 处理；
 * - propsOf<T>({ ... })：对象，键必须为 T 的字段全集。
 */
export type SaveFieldSchema =
    'leaf'
    | { recordOf: SaveFieldSchema }
    | { props: Record<string, SaveFieldSchema> }

/**
 * 以接口 T 的键全集约束白名单对象。多一个键（抄错字段名）或少一个键（接口改动未同步）
 * 都会在这里编译报错，避免"修复存档"把正常数据当异常清除或漏清异常字段。
 */
export function propsOf<T>(props: { [K in keyof Required<T>]: SaveFieldSchema }): SaveFieldSchema {
    return { props }
}

const staStyleScopeSchema = propsOf<StaStyleScope>({
    singleLine: 'leaf',
    singlePtTransfer: 'leaf',
    cluster: 'leaf',
    clusterMember: 'leaf',
})

const staNameCarpetSchema = propsOf<StaNameCarpetConfig>({
    width: 'leaf',
    color: 'leaf',
    opacity: 'leaf',
})

const ptTurnRadiusEntrySchema = propsOf<PtTurnRadiusEntry>({
    corner: 'leaf',
    segHead: 'leaf',
    segTail: 'leaf',
})

const pointSchema = propsOf<ControlPoint>({
    id: 'leaf',
    pos: 'leaf',
    dir: 'leaf',
    sta: 'leaf',
    runningDirPerLine: 'leaf',
    staNumberPerLine: 'leaf',
    staNumberSkipPerLine: 'leaf',
    name: 'leaf',
    nameS: 'leaf',
    pinyinConvertPreset: 'leaf',
    nameP: 'leaf',
    nameSize: 'leaf',
    nameSSize: 'leaf',
    nameAngle: 'leaf',
    nameScaleX: 'leaf',
    nameScaleY: 'leaf',
    nameSScaleX: 'leaf',
    nameSScaleY: 'leaf',
    anchorX: 'leaf',
    anchorY: 'leaf',
    nameCarpet: staNameCarpetSchema,
    noLeader: 'leaf',
    free: 'leaf',
    noCluster: 'leaf',
    staStyleParams: 'leaf',
    staStyleChain: 'leaf',
    staStyleChainScopes: { recordOf: staStyleScopeSchema },
    staStyleChainSpread: 'leaf',
    turnRadiusPerLine: { recordOf: ptTurnRadiusEntrySchema },
})

const pointLinkSchema = propsOf<ControlPointLink>({
    pts: 'leaf',
    type: 'leaf',
})

const pinyinConvertSchema = propsOf<PinyinConvertConfig>({
    rules: 'leaf',
    caseType: 'leaf',
    variantType: 'leaf',
    spaceBetweenChars: 'leaf',
    spaceBetweenMixed: 'leaf',
    uStyle: 'leaf',
    ueStyle: 'leaf',
    vowelApostrophe: 'leaf',
})

const lineTimeInfoSchema = propsOf<LineTimeInfo>({
    propose: 'leaf',
    construct: 'leaf',
    open: 'leaf',
    suspend: 'leaf',
    abandon: 'leaf',
})

const lineGradientSchema = propsOf<LineGradient>({
    targetColor: 'leaf',
    targetLine: 'leaf',
    angle: 'leaf',
    range: 'leaf',
    flipped: 'leaf',
})

// 点/线/组共用的车站样式链字段组（键与 Line、LineGroup、DefaultLineGroupStyle 一致）
const staStyleChainFields: Record<'staStyleChain'|'staStyleChainScopes'|'staStyleChainSpread'|'staStylePriority'|'staStyleParams', SaveFieldSchema> = {
    staStyleChain: 'leaf',
    staStyleChainScopes: { recordOf: staStyleScopeSchema },
    staStyleChainSpread: 'leaf',
    staStylePriority: 'leaf',
    staStyleParams: 'leaf',
}

const lineSchema = propsOf<Line>({
    id: 'leaf',
    pts: 'leaf',
    name: 'leaf',
    nameSub: 'leaf',
    nameShort: 'leaf',
    color: 'leaf',
    colorPre: 'leaf',
    group: 'leaf',
    width: 'leaf',
    ptNameSize: 'leaf',
    ptNameSSize: 'leaf',
    ptNameSnapSize: 'leaf',
    ptSize: 'leaf',
    ptSnapSize: 'leaf',
    type: 'leaf',
    isFilled: 'leaf',
    style: 'leaf',
    tagTextColor: 'leaf',
    zIndex: 'leaf',
    parent: 'leaf',
    gradient: lineGradientSchema,
    isFake: 'leaf',
    carpet: 'leaf',
    carpetWidth: 'leaf',
    carpetOpacity: 'leaf',
    terrainSmooth: 'leaf',
    time: lineTimeInfoSchema,
    cap: 'leaf',
    locked: 'leaf',
    ...staStyleChainFields,
    tagStyleChain: 'leaf',
    tagStyleParams: 'leaf',
})

const patternSchema = propsOf<Pattern>({
    id: 'leaf',
    name: 'leaf',
    width: 'leaf',
    height: 'leaf',
    grid: propsOf<Pattern['grid']>({
        width: 'leaf',
        color: 'leaf',
        opacity: 'leaf',
        horizontal: 'leaf',
        vertical: 'leaf',
        rise27: 'leaf',
        rise45: 'leaf',
        rise63: 'leaf',
        fall27: 'leaf',
        fall45: 'leaf',
        fall63: 'leaf',
    }),
})

const lineStyleSchema = propsOf<LineStyle>({
    id: 'leaf',
    name: 'leaf',
    noBase: 'leaf',
    layers: propsOf<LineStyle['layers'][number]>({
        color: 'leaf',
        colorMode: 'leaf',
        width: 'leaf',
        opacity: 'leaf',
        dash: 'leaf',
        cap: 'leaf',
        pattern: 'leaf',
        patternEmbedded: patternSchema,
    }),
})

const lineGroupSchema = propsOf<LineGroup>({
    id: 'leaf',
    name: 'leaf',
    lineType: 'leaf',
    ...staStyleChainFields,
    tagStyleChain: 'leaf',
    tagStyleParams: 'leaf',
})

const defaultLineGroupStyleSchema = propsOf<DefaultLineGroupStyle>({
    ...staStyleChainFields,
    tagStyleChain: 'leaf',
    tagStyleParams: 'leaf',
})

const styleSliceSchema = propsOf<StyleSlice>({
    id: 'leaf',
    line: 'leaf',
    fromPt: 'leaf',
    toPt: 'leaf',
    style: 'leaf',
})

const timeSliceSchema = propsOf<TimeSlice>({
    id: 'leaf',
    line: 'leaf',
    fromPt: 'leaf',
    toPt: 'leaf',
    time: lineTimeInfoSchema,
})

const textOptionsSchema = propsOf<TextOptions>({
    size: 'leaf',
    color: 'leaf',
    font: 'leaf',
    weight: 'leaf',
    style: 'leaf',
})

const textTagSchema = propsOf<TextTag>({
    id: 'leaf',
    pos: 'leaf',
    forId: 'leaf',
    text: 'leaf',
    textS: 'leaf',
    pinyinConvertPreset: 'leaf',
    textOp: textOptionsSchema,
    textSOp: textOptionsSchema,
    padding: 'leaf',
    textAlign: 'leaf',
    width: 'leaf',
    anchorX: 'leaf',
    anchorY: 'leaf',
    dropCap: 'leaf',
    dropCapLength: 'leaf',
    icon: 'leaf',
    iconWidth: 'leaf',
    opacity: 'leaf',
    angle: 'leaf',
    carpet: 'leaf',
    carpetWidth: 'leaf',
    carpetOpacity: 'leaf',
    sunken: 'leaf',
    zIndex: 'leaf',
    tagStyleChain: 'leaf',
    tagStyleParams: 'leaf',
})

const textTagIconSchema = propsOf<TextTagIcon>({
    id: 'leaf',
    name: 'leaf',
    url: 'leaf',
    width: 'leaf',
})

// StaStyleResource 与 TagStyleResource 同构（此处以 StaStyleResource 为准，两者结构一致）
const styleResourceSchema = propsOf<StaStyleResource>({
    id: 'leaf',
    name: 'leaf',
    code: 'leaf',
    copyrightOwner: 'leaf',
    license: 'leaf',
    caveats: 'leaf',
    summary: 'leaf',
    description: 'leaf',
})

const customToolResourceSchema = propsOf<CustomToolResource>({
    id: 'leaf',
    name: 'leaf',
    url: 'leaf',
})

const dataSourceSchema = propsOf<DataSource>({
    id: 'leaf',
    name: 'leaf',
    url: 'leaf',
    type: 'leaf',
    autoUpdate: 'leaf',
    overwriteSameName: 'leaf',
})

const selectionGroupSchema = propsOf<SelectionGroup>({
    id: 'leaf',
    name: 'leaf',
    ptIds: 'leaf',
    tagIds: 'leaf',
})

const bgRefImageSchema = propsOf<BgRefImageConfig>({
    url: 'leaf',
    export: 'leaf',
    opacity: 'leaf',
    left: 'leaf',
    right: 'leaf',
    top: 'leaf',
    bottom: 'leaf',
    width: 'leaf',
    height: 'leaf',
})

const lineWidthMappedValueSchema = propsOf<NonNullable<Config['lineWidthMapped'][string]>>({
    staSize: 'leaf',
    staNameSize: 'leaf',
    staNameSSize: 'leaf',
    staSnapSize: 'leaf',
    staNameSnapSize: 'leaf',
})

const textTagPerTypeGlobalSchema = propsOf<TextTagPerTypeGlobalConfig>({
    padding: 'leaf',
    fontSize: 'leaf',
    subFontSize: 'leaf',
    textAlign: 'leaf',
    anchorX: 'leaf',
    anchorY: 'leaf',
    width: 'leaf',
    edgeAnchorOutsidePadding: 'leaf',
})

const pinyinConvertPresetSchema = propsOf<PinyinConvertPreset>({
    name: 'leaf',
    convert: pinyinConvertSchema,
})

const configSchema = propsOf<Config>({
    bgColor: 'leaf',
    bgRefImage: bgRefImageSchema,
    lineWidth: 'leaf',
    lineCarpetWiden: 'leaf',
    lineCarpet: 'leaf',
    lineCarpetOpacity: 'leaf',
    terrainSmooth: 'leaf',
    terrainSmoothCarpet: 'leaf',
    terrainSmoothCarpetWiden: 'leaf',
    terrainSmoothCarpetOpacity: 'leaf',
    lineTurnAreaRadius: 'leaf',
    lineTurn45Ratio: 'leaf',
    lineTurn135Ratio: 'leaf',
    lineWidthMapped: { recordOf: lineWidthMappedValueSchema },
    lineExtensionHandleLengthVert: 'leaf',
    lineExtensionHandleLengthInc: 'leaf',
    ptBareSize: 'leaf',
    ptBareLineWidth: 'leaf',
    ptBareLineColor: 'leaf',
    ptBareLineColorSelected: 'leaf',
    ptStaSize: 'leaf',
    ptStaLineWidth: 'leaf',
    ptStaFillColor: 'leaf',
    ptStaExchangeLineColor: 'leaf',
    staStyleChain: 'leaf',
    staStyleChainScopes: { recordOf: staStyleScopeSchema },
    staStyleChainSpread: 'leaf',
    lineGroupDefault: defaultLineGroupStyleSchema,
    tagStyleChain: 'leaf',
    staStyleParams: 'leaf',
    tagStyleParams: 'leaf',
    staNameFontSize: 'leaf',
    staNameFont: 'leaf',
    staNameFontWeight: 'leaf',
    staNameFontStyle: 'leaf',
    staNameRowHeight: 'leaf',
    staNameColor: 'leaf',
    staNameSubFontSize: 'leaf',
    staNameSubFont: 'leaf',
    staNameSubFontWeight: 'leaf',
    staNameSubFontStyle: 'leaf',
    staNameSubRowHeight: 'leaf',
    staNameSubColor: 'leaf',
    staNameCarpet: staNameCarpetSchema,
    gridMainLineColor: 'leaf',
    gridSubLineColor: 'leaf',
    clickPtThrs: 'leaf',
    clickLineThrs: 'leaf',
    cursorSize: 'leaf',
    cursorLineWidth: 'leaf',
    snapOctaClingPtPtDist: 'leaf',
    snapOctaClingPtNameDist: 'leaf',
    snapOctaRayPtPtThrs: 'leaf',
    snapOctaClingPtPtThrs: 'leaf',
    snapOctaClingPtNameThrs: 'leaf',
    snapOctaRayPtNameThrs: 'leaf',
    snapGridThrs: 'leaf',
    snapRayAngles: 'leaf',
    snapRayAnglesForFree: 'leaf',
    freePtClusterMode: 'leaf',
    colorPresetArea: 'leaf',
    colorPresetWater: 'leaf',
    colorPresetGreenland: 'leaf',
    colorPresetIsland: 'leaf',
    textTagFont: 'leaf',
    textTagFontStyle: 'leaf',
    textTagFontWeight: 'leaf',
    textTagFontSizeBase: 'leaf',
    textTagFontColorHex: 'leaf',
    textTagRowHeightBase: 'leaf',
    textTagSubFont: 'leaf',
    textTagSubFontStyle: 'leaf',
    textTagSubFontWeight: 'leaf',
    textTagSubFontSizeBase: 'leaf',
    textTagSubFontColorHex: 'leaf',
    textTagSubRowHeightBase: 'leaf',
    textTagPlain: textTagPerTypeGlobalSchema,
    textTagForLine: textTagPerTypeGlobalSchema,
    textTagCarpet: 'leaf',
    textTagCarpetWidth: 'leaf',
    textTagCarpetOpacity: 'leaf',
    textTagForLineDropCap: 'leaf',
    textTagForLineDropCapDetect: 'leaf',
    textTagForTerrain: textTagPerTypeGlobalSchema,
    pinyinConvert: pinyinConvertSchema,
    pinyinConvertPresets: pinyinConvertPresetSchema,
    customToolDisabled: 'leaf',
    customToolParams: 'leaf',
    configVersion: 'leaf',
})

const metaSchema = propsOf<SaveMetaData>({
    lineStylesVersion: 'leaf',
    textTagIconsVersion: 'leaf',
    patternsVersion: 'leaf',
    dataSourcesVersion: 'leaf',
    chatEnabled: 'leaf',
    collabEnabled: 'leaf',
    autoUpdateCloudSvg: propsOf<NonNullable<SaveMetaData['autoUpdateCloudSvg']>>({
        enabled: 'leaf',
    }),
})

/** 顶层存档结构（对应 Save 接口） */
export const saveSchema: SaveFieldSchema = propsOf<Save>({
    idIncre: 'leaf',
    points: pointSchema,
    pointLinks: pointLinkSchema,
    lines: lineSchema,
    lineStyles: lineStyleSchema,
    lineGroups: lineGroupSchema,
    styleSlices: styleSliceSchema,
    timeSlices: timeSliceSchema,
    textTags: textTagSchema,
    textTagIcons: textTagIconSchema,
    staStyles: styleResourceSchema,
    tagStyles: styleResourceSchema,
    customTools: customToolResourceSchema,
    patterns: patternSchema,
    dataSources: dataSourceSchema,
    selectionGroups: selectionGroupSchema,
    cvsSize: 'leaf',
    config: configSchema,
    meta: metaSchema,
})
