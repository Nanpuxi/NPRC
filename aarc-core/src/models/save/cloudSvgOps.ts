// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useMainCvsDispatcher } from "aarc-core/models/cvs/dispatchers/mainCvsDispatcher";

/** 云端SVG上传实现，由宿主注入（web 用 HTTP 上传，tauri 可写本地文件） */
export type CloudSvgUploader = (saveId: number, svgBlob: Blob) => Promise<boolean>

let uploader: CloudSvgUploader | undefined

export function initCloudSvgUploader(u: CloudSvgUploader) {
    uploader = u
}

/** 宿主是否已注入云端SVG上传实现；未注入时 core 隐藏相关入口 */
export function hasCloudSvgUploader(): boolean {
    return !!uploader
}

export async function renderAndUploadCloudSvg(saveId: number): Promise<boolean> {
    const mainCvsDispatcher = useMainCvsDispatcher()
    try {
        const svgBlob = await mainCvsDispatcher.renderMainCvsToSvgBlob({
            withAds: 'no',
            withBgRefImage: false,
            withGridLayer: 'none'
        })
        if (!uploader) {
            console.error('云端SVG上传实现未注入')
            return false
        }
        return await uploader(saveId, svgBlob)
    } catch (e) {
        console.error('渲染或上传云端SVG失败', e)
        return false
    }
}
