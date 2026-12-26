// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { getUserFileUploader, UserFileResourceUploadResult } from "./lineStyleResourceOps"

/**
 * 上传载荷：工具 JSON 包装格式（单元素数组 [{ name, code, ...元数据 }]，
 * 与 dataSource 合并格式/upload 下载格式同构）。注意与 save 侧的
 * CustomToolResource（{id, name, url} 引用，2026-11-18 引用化改型）不同型——
 * 上传携带脚本本体，存档只存引用。
 */
export interface CustomToolUploadEntry {
    name?: string
    code: string
    copyrightOwner?: string
    license?: string
    caveats?: string
    summary?: string
    description?: string
}

/**
 * 把一条自定义工具脚本上传为 UserFile 资源（docs/diy-custom-tool/README.md
 * §7 批次 D 剩余）：打包为 JSON（单元素数组 [{ name, code, ...元数据 }]），
 * 缩略图 = 创作者自选图片经正方形裁剪压缩的头像（customTool/avatar.ts，
 * 调用方准备）。与 staStyle 的程序渲染头像不同，工具无法固定方式自渲染头像，
 * 故头像由创作者提供。
 * 调用方须先做握手预检（precheckCustomToolCode）——预览/握手失败即中止上传。
 * 同名资源的 preflight 与覆盖确认由宿主注入的上传器负责。
 */
export async function uploadCustomToolAsResource(
    entry: CustomToolUploadEntry,
    thumb: Blob
): Promise<UserFileResourceUploadResult> {
    const uploader = getUserFileUploader()
    if (!uploader)
        return 'failed'
    const { name, code, ...meta } = entry
    const file = new Blob(
        [JSON.stringify([{ name, code, ...meta }], null, 2)],
        { type: 'application/json' })
    const displayName = entry.name?.trim() || '未命名自定义工具'
    try {
        return await uploader({
            file,
            fileName: 'customTool.json',
            thumb,
            displayName,
            type: 'customTool'
        })
    } catch (e) {
        console.error('上传自定义工具资源失败', e)
        return 'failed'
    }
}
