// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { computed } from 'vue';
import { useLineTimeStore } from 'aarc-core/models/stores/saveDerived/slice/lineTimeStore';
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore';
import { useMiniatureCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/miniatureCvsDispatcher';
import { useImageExport } from './useImageExport';
import { storeToRefs } from 'pinia';
import { useExportLocalConfigStore } from 'aarc-core/app/localConfig/exportLocalConfig';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { LineType, type Line } from 'aarc-core/models/save';
import { clamp } from 'aarc-core/utils/lang/clamp';

// 动画导出配置的上下限常量
export const ANIMATED_EXPORT_LIMITS = {
    interval: { min: 100, max: 3000 },
    sideLength: { options: [256, 512, 1024, 2048] as const, min: 256, max: 2048 },
    lineWidth: { min: 1, max: 20 }
} as const

export interface FrameData {
    imageData: ImageData
    delayMs: number
}

export interface AnimatedExportOptions {
    canvasSize?: number
    lineWidth?: number
    frameDelayMs?: number
}

export interface RenderedFramesResult {
    frames: FrameData[]
    canvasSize: number
}

export function useAnimatedExport() {
    const {
        exporting,
        exported,
        exportFailedMsg,
        startExport,
        finishExport,
        setExportFailed,
        triggerDownload
    } = useImageExport()

    const miniatureCvsDispatcher = useMiniatureCvsDispatcher()
    const renderOptions = useRenderOptionsStore()
    const { animationMini: animConfig } = storeToRefs(useExportLocalConfigStore())

    /**
     * 获取动画时间点（包含初始状态）
     */
    function getAnimationTimePoints(): number[] | null {
        const { getUniqueTimeValues } = useLineTimeStore()
        const timePoints = [...getUniqueTimeValues({
            types: ['open'],
            onlyOpened: true
        })]

        if (timePoints.length < 2) {
            return null
        }

        // 在开头添加一个时间点，展示初始状态
        const firstTime = timePoints.at(0) ?? 0
        timePoints.unshift(firstTime - 10)

        return timePoints
    }

    /**
     * 渲染所有帧（通用逻辑）
     */
    async function renderFrames(options: AnimatedExportOptions): Promise<RenderedFramesResult | null> {
        let {
            canvasSize = animConfig.value.mini.sideLength,
            lineWidth = animConfig.value.mini.lineWidth,
            frameDelayMs = animConfig.value.interval
        } = options

        if(typeof frameDelayMs != 'number')
            frameDelayMs = 800
        frameDelayMs = clamp(frameDelayMs, ANIMATED_EXPORT_LIMITS.interval.min, ANIMATED_EXPORT_LIMITS.interval.max)

        if(typeof canvasSize != 'number')
            canvasSize = 256
        canvasSize = clamp(canvasSize, ANIMATED_EXPORT_LIMITS.sideLength.min, ANIMATED_EXPORT_LIMITS.sideLength.max)

        if(typeof lineWidth != 'number')
            lineWidth = 2
        lineWidth = clamp(lineWidth, ANIMATED_EXPORT_LIMITS.lineWidth.min, ANIMATED_EXPORT_LIMITS.lineWidth.max)

        const { linesSortedByOpenState } = storeToRefs(useLineTimeStore())
        const { linesSortedByZIndex } = storeToRefs(useSaveStore())
        const lines = computed<Line[]>(() => {
            const commonLines = linesSortedByOpenState.value.filter(l => l.type === LineType.common)
            const terrainLines = linesSortedByZIndex.value.filter(l => l.type === LineType.terrain)
            return [...commonLines, ...terrainLines]
        })

        const timePoints = getAnimationTimePoints()
        if (!timePoints) {
            setExportFailed('请为线路添加\n开通时间设置')
            return null
        }

        const frames: FrameData[] = []

        try {
            for (const time of timePoints) {
                // 设置当前时间点（使用覆盖机制，不影响用户设置）
                renderOptions.setTimeMomentOverride(time)

                // 渲染缩略图帧
                const cvs = miniatureCvsDispatcher.renderMiniatureCvs({
                    sideLength: canvasSize,
                    lineWidth,
                    lines: lines.value,
                    filterNotOpened: animConfig.value.hideNotOpened
                })
                const ctx = cvs.getContext('2d')!
                const imageData = ctx.getImageData(0, 0, cvs.width, cvs.height)

                // 复制数据（因为 imageData.data 会被复用）
                frames.push({
                    imageData,
                    delayMs: frameDelayMs
                })
            }

            return { frames, canvasSize }
        } catch (e) {
            console.error(e)
            setExportFailed('渲染帧时出错')
            return null
        }
    }

    /**
     * 清理资源（清除时间覆盖）
     */
    function cleanup(): void {
        renderOptions.setTimeMomentOverride(undefined)
    }

    /**
     * 触发下载，并在 60 秒后复位"已导出"状态
     */
    function downloadBlob(blob: Blob, fileName: string): void {
        triggerDownload(blob, fileName)
        setTimeout(() => {
            exported.value = false
        }, 60000)
    }

    return {
        // state
        exporting,
        exported,
        exportFailedMsg,
        // methods
        startExport,
        finishExport,
        setExportFailed,
        getAnimationTimePoints,
        renderFrames,
        cleanup,
        downloadBlob
    }
}
