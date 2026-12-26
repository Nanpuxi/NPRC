// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";
import { localConfigKeyPrefix } from "./common/keyPrefix";

export type ExportFileNameStyle = 'plain'|'date'|'dateTime'|'lineCount'
export type AdsRenderType = 'no'|'less'|'more'
export type ExportGridLayer = 'none'|'under'|'over'
export type ExportGridLevel = 1|2|3|4|5
export interface ExportWatermarkLocalConfig{
    enabled?:boolean,
    enabledPreview?:boolean
    text?:string,
    fontSize?:number|string
    opacity?:number|string
    coverMode?:'under'|'over'
    xDist?:number|string
    yDist?:number|string
    xOffset?:number|string
    rotate?:number|string
}
export interface ExportAccentuationConfig{
    enabledPreview?:boolean
    spread?: boolean
    terrain?: boolean
}
export interface ExportTimeConfig{
    enabledPreview?:boolean
}
export interface ExportMiniConfig{
    sideLength: number,
    lineWidth: number
}
export interface ExportAnimationConfig{
    interval: number
    hideNotOpened: boolean
    fileFormat: 'gif'|'png'
}
export interface ExportAnimationMiniConfig extends ExportAnimationConfig{
    mini: ExportMiniConfig
}
export interface ExportMiniImageConfig extends ExportMiniConfig{
    fileFormat: 'png'|'webp'|'jpeg'|'svg'
    timeStr: string
    hideNotOpened: boolean
}

export const useExportLocalConfigStore = defineStore('exportLocalConfig',()=>{
    const fileNameStyle = ref<ExportFileNameStyle>('lineCount')
    const fileFormat = ref<'png'|'webp'|'jpeg'|'svg'>('webp')
    const fileQuality = ref(1)
    const pixelRestrict = ref<string|number>('')
    const pixelRestrictMode = ref<'max'|'exact'>('max')
    const ads = ref<AdsRenderType>('no')

    const watermark = ref<ExportWatermarkLocalConfig>(waterMarkDefault())
    function waterMarkDefault():ExportWatermarkLocalConfig{
        return {
            enabled:false, enabledPreview:false, 
            text:'测试水印', fontSize:300, opacity:0.1, coverMode:'under',
            xDist:400, yDist:300, xOffset:400, rotate:0
        }
    }
    function watermarkReset(){
        const defaultVal = waterMarkDefault()
        watermark.value = defaultVal
        return defaultVal
    }

    const accentuation = ref<ExportAccentuationConfig>({
        enabledPreview: true, spread: true, terrain: true
    })
    const time = ref<ExportTimeConfig>({
        enabledPreview: true
    })
    const animationMini = ref<ExportAnimationMiniConfig>({
        interval: 800,
        fileFormat: 'gif',
        hideNotOpened: true,
        mini: {
            sideLength: 256,
            lineWidth: 2
        }
    })
    const miniImage = ref<ExportMiniImageConfig>({
        fileFormat: 'png',
        sideLength: 256,
        lineWidth: 2,
        timeStr: '',
        hideNotOpened: false
    })

    const bgRefImage = ref<boolean>(true)
    const grid = ref<{
        layer: ExportGridLayer,
        level: ExportGridLevel
    }>({
        layer: 'none',
        level: 3
    })

    return {
        fileNameStyle,
        fileFormat,
        fileQuality,
        pixelRestrict,
        pixelRestrictMode,
        ads,
        watermark,
        watermarkReset,
        waterMarkDefault,
        accentuation,
        time,
        animationMini,
        miniImage,
        bgRefImage,
        grid
    }
},
{
    persist:{
        key: `${localConfigKeyPrefix}-export` 
    }
})