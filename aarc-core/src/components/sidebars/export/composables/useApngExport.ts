// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import UPNG from 'upng-js'
import { useAnimatedExport, type AnimatedExportOptions } from './useAnimatedExport';

export interface ApngExportOptions extends AnimatedExportOptions {
    fileName: string
}

export function useApngExport() {
    const {
        exporting,
        exported,
        exportFailedMsg,
        startExport,
        finishExport,
        setExportFailed,
        renderFrames,
        cleanup,
        downloadBlob
    } = useAnimatedExport()

    async function exportApng(options: ApngExportOptions): Promise<void> {
        const { fileName } = options

        startExport()

        const result = await renderFrames(options)
        if (!result) {
            finishExport()
            return
        }

        const { frames, canvasSize } = result

        try {
            // 转换 FrameData 为 UPNG 需要的格式
            const frameBuffers = frames.map(f => f.imageData.data.buffer.slice(0))
            const delays = frames.map(f => f.delayMs)

            // 编码为 APNG
            const apngBuffer = UPNG.encode(frameBuffers, canvasSize, canvasSize, 0, delays)
            const blob = new Blob([apngBuffer], { type: 'image/png' })

            const finalFileName = fileName.replace(/\.\w+$/, '.png')
            downloadBlob(blob, finalFileName)
        } catch (e) {
            console.error(e)
            setExportFailed('生成动图时出错')
        } finally {
            cleanup()
            finishExport()
        }
    }

    return {
        exporting,
        exported,
        exportFailedMsg,
        exportApng
    }
}
