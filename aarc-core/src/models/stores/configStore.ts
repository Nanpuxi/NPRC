// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { sqrt2 } from "aarc-core/utils/consts"
import { defineStore } from "pinia"
import { computed, ref } from "vue"
import { Config, ConfigInSave, TextTagPerTypeGlobalConfig } from "../config"
import { useSaveStore } from "./saveStore"
import { ColorPreset, Line, LineType } from "../save"
import type { TurnRadiusContext, TurnRadiusResolution } from "aarc-core/utils/lineUtils/buildLinePathGeometry"
import { cornerTurnInput } from "aarc-core/utils/lineUtils/buildLinePathGeometry"
import { FormalPt } from "../coord"
import { coordDist } from "aarc-core/utils/coordUtils/coordDist"
import { WayRel } from "aarc-core/utils/rayUtils/rayParallel"
import rfdc from "rfdc"
import { removeKeyIfSame } from "aarc-core/utils/lang/removeKeyIfSame"
import { isKeyOf } from "aarc-core/utils/type/IsKeyOf"
import { isZero } from "aarc-core/utils/sgn"

// 45°/135° 圆角半径缩放系数（原魔数提取，供 numeric 与 WayRel 分支共用）
// tan(67.5°) = sqrt(2)+1 ≈ 2.4142135
export const turn45Tan67_5 = 2.4142135
// 0.618 为视觉微调系数：45° 圆角比直角略小，135° 略大
export const turn45VisualFactor = 0.618
export const turn45Ratio = turn45Tan67_5 * turn45VisualFactor
// 作为可编辑配置的默认值：两者都是“×基础值”的倍率，45° 取原折算的倒数
export const turn45RatioDefault = 1 / turn45Ratio
export const turn135RatioDefault = turn45Ratio

export const configDefault:Config = {
    bgColor: '#ffffff',
    bgRefImage: {},

    lineWidth: 14,
    lineCarpetWiden: 7,
    lineCarpet: true,
    lineCarpetOpacity: 1,
    terrainSmooth: true,
    terrainSmoothCarpet: true,
    terrainSmoothCarpetWiden: 7,
    terrainSmoothCarpetOpacity: 1,
    lineTurnAreaRadius: 30,
    lineTurn45Ratio: turn45RatioDefault,
    lineTurn135Ratio: turn135RatioDefault,
    lineWidthMapped: {},
    lineExtensionHandleLengthVert: '',
    lineExtensionHandleLengthInc: '',

    ptBareSize: 12,
    ptBareLineWidth: 3,
    ptBareLineColor: '#666666',
    ptBareLineColorSelected: '#000000',
    ptStaSize: 10,
    ptStaLineWidth: 4,
    ptStaFillColor: '#ffffff',
    ptStaExchangeLineColor: '#999999',
    staStyleChain: [],
    staStyleChainScopes: {},
    staStyleChainSpread: {},
    lineGroupDefault: {},
    tagStyleChain: [],
    staStyleParams: {},
    tagStyleParams: {},
    customToolDisabled: [],
    customToolParams: {},

    staNameFontSize: 26,
    staNameFont: '',
    staNameFontWeight: '',
    staNameFontStyle: '',
    staNameRowHeight: 30,
    staNameColor: '#000000',
    staNameSubFontSize: 18,
    staNameSubFont: '',
    staNameSubFontWeight: '',
    staNameSubFontStyle: '',
    staNameSubRowHeight: 20,
    staNameSubColor: '#888888',
    staNameCarpet: {},

    gridMainLineColor: '#bbbbbb',
    gridSubLineColor: '#cccccc',

    clickPtThrs: 24,
    clickLineThrs: 12,

    cursorSize: 14,
    cursorLineWidth: 4,

    snapOctaClingPtPtDist: 25,
    snapOctaClingPtNameDist: 18,
    snapOctaRayPtPtThrs: 16,
    snapOctaClingPtPtThrs: 10,
    snapOctaClingPtNameThrs: 8,
    snapOctaRayPtNameThrs: 6,
    snapGridThrs: 6,
    snapRayAngles: ['0', '45', '90', '135'],
    snapRayAnglesForFree: [],
    freePtClusterMode: 'loose',

    colorPresetArea: '#cccccc',
    colorPresetWater: '#c3e5eb',
    colorPresetGreenland: '#ceeda4',
    colorPresetIsland: '#ffffff',

    textTagFont: '',
    textTagFontWeight: '',
    textTagFontStyle: '',
    textTagFontSizeBase: 30,
    textTagFontColorHex: '#333333',
    textTagRowHeightBase: 34,
    textTagSubFont: '',
    textTagSubFontWeight: '',
    textTagSubFontStyle: '',
    textTagSubFontSizeBase: 16,
    textTagSubRowHeightBase: 18,
    textTagSubFontColorHex: '#999999',
    textTagPlain:{},
    textTagForLine:{},
    textTagCarpet:true,
    textTagCarpetWidth:1,
    textTagCarpetOpacity:1,
    textTagForLineDropCap:true,
    textTagForLineDropCapDetect:'classic',
    textTagForTerrain:{},

    pinyinConvert:{ spaceBetweenMixed: true },
    pinyinConvertPresets:[],

    configVersion:0
}

export const useConfigStore = defineStore('config', ()=>{
    const deepClone = rfdc()
    const config = ref<Config>(deepClone(configDefault))
    const saveStore = useSaveStore()
    function readConfigFromSave(){
        config.value = deepClone(configDefault)
        if(!saveStore.save?.config)
            return;
        const sc = saveStore.save.config;
        Object.assign(config.value, sc)
        purgeUnknownKeys()
        normalizeSnapRayAngles()
        normalizeTextTagConfigs()
        normalizePinyinConvertPresets()
        normalizePinyinConvertDefaults()
        normalizeTurnRatios()
    }
    function writeConfigToSave(){
        const configNow = deepClone(config.value)
        removeKeyIfSame(configNow, deepClone(configDefault))
        if(saveStore.save)
            saveStore.save.config = configNow
    }
    function getConfigForExporting(){
        const configNow = deepClone(config.value)
        removeKeyIfSame(configNow, deepClone(configDefault))
        return configNow
    }
    function importConfig(c:ConfigInSave){
        console.log('正在导入配置：', deepClone(c))
        Object.assign(config.value, c)
        purgeUnknownKeys()
        normalizeSnapRayAngles()
        normalizeTextTagConfigs()
        normalizePinyinConvertPresets()
        normalizePinyinConvertDefaults()
        normalizeTurnRatios()
        console.log('写入后的配置：', deepClone(config.value))
    }

    /**
     * 清除不在 configDefault 中的键。存档里结构之外的异常/废弃字段不能进入本响应式配置——
     * 否则"修复存档"（saveSanitize.ts）清掉存档侧的副本后，保存时 writeConfigToSave
     * 又会把这里残留的副本写回存档，导致异常字段"复活"（修复→保存→重载后再次出现）。
     */
    function purgeUnknownKeys(){
        const validKeys = Object.keys(configDefault)
        for(const k in config.value){
            if(!validKeys.includes(k) && isKeyOf(k, config.value)){
                delete config.value[k]
            }
        }
    }

    /** 确保 snapRayAngles / snapRayAnglesForFree 为字符串数组（兼容旧存档/手动编辑的 number[]） */
    function normalizeSnapRayAngles(){
        normalizeSnapRayAngleKey('snapRayAngles')
        normalizeSnapRayAngleKey('snapRayAnglesForFree')
    }
    function normalizeSnapRayAngleKey(key: 'snapRayAngles' | 'snapRayAnglesForFree'){
        const raw = config.value[key]
        if(!Array.isArray(raw)){
            config.value[key] = [...configDefault[key]]
            return
        }
        config.value[key] = raw.map(v => String(v))
    }

    /** 确保 pinyinConvertPresets 为数组，且每项都有可就地编辑的 convert 对象 */
    function normalizePinyinConvertPresets(){
        const raw = config.value.pinyinConvertPresets
        if(!Array.isArray(raw)){
            config.value.pinyinConvertPresets = []
            return
        }
        config.value.pinyinConvertPresets = raw
            .filter(p=>!!p && typeof p.name === 'string')
            .map(p=>{
                const convert = p.convert && typeof p.convert === 'object' ? p.convert : {}
                convert.spaceBetweenMixed ??= true
                return { name: p.name, convert }
            })
    }

    /** 存档默认的“中英空格”缺省回填 true（旧存档升级已回填，这里兜导入/协作等旁路） */
    function normalizePinyinConvertDefaults(){
        config.value.pinyinConvert ??= {}
        config.value.pinyinConvert.spaceBetweenMixed ??= true
    }

    /** 45°/135° 圆角倍率：非有限数/非正数会污染半径计算，回退内置默认 */
    function normalizeTurnRatios(){
        normalizeTurnRatio('lineTurn45Ratio', turn45RatioDefault)
        normalizeTurnRatio('lineTurn135Ratio', turn135RatioDefault)
    }
    function normalizeTurnRatio(key:'lineTurn45Ratio'|'lineTurn135Ratio', fallback:number){
        const v = config.value[key]
        if(typeof v !== 'number' || !isFinite(v) || v <= 0)
            config.value[key] = fallback
    }
    /** 45°/135° 圆角倍率的当前生效值（兜旁路写入的非法值） */
    function getTurn45Ratio(){
        const v = config.value.lineTurn45Ratio
        return typeof v === 'number' && isFinite(v) && v > 0 ? v : turn45RatioDefault
    }
    function getTurn135Ratio(){
        const v = config.value.lineTurn135Ratio
        return typeof v === 'number' && isFinite(v) && v > 0 ? v : turn135RatioDefault
    }

    /**
     * 清洗文本标签的全局倍率。这些值可能来自存档、导入配置或协作对端，
     * 清空后的 '' 和 0 字号会让文字画不出来，NaN 还会污染命中测试矩形。
     */
    function normalizeTextTagConfigs(){
        normalizeTextTagNumbers(config.value.textTagPlain)
        normalizeTextTagNumbers(config.value.textTagForLine)
        normalizeTextTagNumbers(config.value.textTagForTerrain)
    }
    function normalizeTextTagNumbers(g:TextTagPerTypeGlobalConfig){
        for(const key of ['fontSize', 'subFontSize', 'padding', 'width'] as const){
            // 存档里这些值可能是字符串（旧的 input 不做类型转换），声明类型不可信
            const raw = g[key] as number | string | undefined
            // 清空后的 '' 视作未设置
            const v = typeof raw == 'string' && !raw.trim() ? NaN : Number(raw)
            // width 的 0 表示“关闭拉长”、padding 的 0 表示“无边距”，都是合法值
            const allowZero = key == 'padding' || key == 'width'
            g[key] = Number.isFinite(v) && v >= 0 && (allowZero || v > 0) ? v : undefined
        }
    }

    const clickPtThrsSq = computed<number>(()=>
        config.value.clickPtThrs ** 2)
    const clickLineThrsSq = computed<number>(()=>
        config.value.clickLineThrs ** 2)
    const clickLineThrs_sqrt2_sq = computed<number>(()=>
        (config.value.clickLineThrs * sqrt2) ** 2)
    const snapOctaClingPtNameThrsSq = computed<number>(()=>
        config.value.snapOctaClingPtNameThrs ** 2)
    const snapRayAnglesForFreeEnabled = computed<boolean>(()=>
        config.value.snapRayAnglesForFree.length > 0)
    
    function getPresetColor(presetType:ColorPreset){
        if(presetType == ColorPreset.water)
            return config.value.colorPresetWater
        if(presetType == ColorPreset.greenland)
            return config.value.colorPresetGreenland
        if(presetType == ColorPreset.area)
            return config.value.colorPresetArea
        if(presetType == ColorPreset.island)
            return config.value.colorPresetIsland
        return 'black'
    }
    /** 由基值折算出实际圆角半径（线宽倍率、justify 偏移、45°/135° 倍率） */
    function radiusFromBase(line:Line|number, turnRel:WayRel|number, justify:'outer'|'middle'|'inner', baseRadius:number){
        const ratio45 = getTurn45Ratio()
        const ratio135 = getTurn135Ratio()
        let lineWidthRatio = (typeof line == 'number' ? line : line.width) || 1
        let base = baseRadius;
        if(typeof line !== 'number' && line.type===LineType.common)
            base *= lineWidthRatio
        let radius:number
        if(justify==='middle'){
            radius = base
        }else{
            const justifyBy = config.value.lineWidth * lineWidthRatio / 2
            radius = justify==='outer' ? base - justifyBy : base + justifyBy
        }
        if(radius<0)
            radius = 0
        // 任意角度（以弧度传入）时，默认半径保持与 90° 相同；
        // 若接近 45° 或 135°，则保持与原 8 方向一致的行为。
        else if(typeof turnRel === 'number'){
            if(isZero(turnRel - Math.PI / 4))
                radius *= ratio45
            else if(isZero(turnRel - 3 * Math.PI / 4))
                radius *= ratio135
        }
        else if(turnRel === '45')
            radius *= ratio45
        else if(turnRel === '135'){
            radius *= ratio135
        }
        return radius
    }
    function getTurnRadiusOf(line:Line|number, turnRel:WayRel|number, justify:'outer'|'middle'|'inner' = 'inner'){
        return radiusFromBase(line, turnRel, justify, config.value.lineTurnAreaRadius)
    }
    /**
     * 按顶点的控制点身份解析“点位转角半径”（最终绘制值，仅查本顶点所在线路的配置）。
     * 候选：本点顶点（ctlPtId→corner）、段首衍生拐点（nearHeadPtId→segHead）、
     * 段尾衍生拐点（nearTailPtId→segTail）；多个命中时取较小值，全无则 undefined（回退全局）。
     */
    function resolvePointTurnRadius(ctx:Pick<TurnRadiusContext,'line'|'ctlPtId'|'nearHeadPtId'|'nearTailPtId'>){
        const candidates:number[] = []
        function pushCandidate(ptId:number|undefined, slot:'corner'|'segHead'|'segTail'){
            if(ptId === undefined)
                return
            const pt = saveStore.getPtById(ptId)
            if(!pt)
                return
            const v = pt.turnRadiusPerLine?.[ctx.line.id]?.[slot]
            if(v !== undefined)
                candidates.push(v)
        }
        pushCandidate(ctx.ctlPtId, 'corner')
        pushCandidate(ctx.nearHeadPtId, 'segHead')
        pushCandidate(ctx.nearTailPtId, 'segTail')
        if(candidates.length === 0)
            return undefined
        return Math.min(...candidates)
    }
    /**
     * 渲染/采样主链路的半径入口：优先按点配置（即最终绘制值，原样使用），
     * 未配置回退全局（lineTurnAreaRadius 基值，线宽倍率/justify/45° 折算照常）。
     * 按点显式配置时返回 clampToHalfSeg=false——跳过“不超过前后段半长”的保护钳制，
     * 过大的几何后果由用户自行承担；回退全局时保留保护。
     */
    function getTurnRadiusOfCtx(ctx:TurnRadiusContext):TurnRadiusResolution{
        const ptRadius = resolvePointTurnRadius(ctx)
        if(ptRadius !== undefined)
            return { radius: ptRadius, clampToHalfSeg: false }
        return {
            radius: radiusFromBase(ctx.line, ctx.relOrTheta, 'inner', config.value.lineTurnAreaRadius),
            clampToHalfSeg: true,
        }
    }
    /**
     * 某顶点拐角“当前生效”的半径（含相邻按点配置的 min 与全局折算，不含半段长钳制）。
     * 退化拐角（零长段/近平行、端点无拐角）返回 undefined。供 UI“自定义”初始化：填入后视觉效果不变。
     */
    function getEffectiveTurnRadiusAt(line:Line, prevFormal:FormalPt, nowFormal:FormalPt, nextFormal:FormalPt){
        const input = cornerTurnInput(prevFormal, nowFormal, nextFormal)
        if(input === undefined)
            return undefined
        return getTurnRadiusOfCtx({
            line,
            relOrTheta: input,
            prevPt: prevFormal.pos, nowPt: nowFormal.pos, nextPt: nextFormal.pos,
            prevDist: coordDist(prevFormal.pos, nowFormal.pos),
            nextDist: coordDist(nowFormal.pos, nextFormal.pos),
            ctlPtId: nowFormal.ptId,
            nearHeadPtId: nowFormal.nearHeadPtId,
            nearTailPtId: nowFormal.nearTailPtId,
        }).radius
    }

    return { 
        config, readConfigFromSave, writeConfigToSave,
        getConfigForExporting, importConfig, purgeUnknownConfigKeys: purgeUnknownKeys,
        clickPtThrsSq, clickLineThrsSq, clickLineThrs_sqrt2_sq, 
        snapOctaClingPtNameThrsSq, snapRayAnglesForFreeEnabled,
        getPresetColor, getTurnRadiusOf, getTurnRadiusOfCtx, resolvePointTurnRadius, getEffectiveTurnRadiusAt,
        getTurn45Ratio, getTurn135Ratio
    }
})