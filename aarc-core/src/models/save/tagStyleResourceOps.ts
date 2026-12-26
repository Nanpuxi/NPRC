// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { TagStyleResource } from "../save"
import { renderTagStyleAvatarBlob } from "aarc-core/models/cvs/tagStyle/avatar"
import {
    getUserFileUploader, UserFileResourceUploadResult
} from "./lineStyleResourceOps"

/**
 * 把一条文本标签样式脚本上传为 UserFile 资源（docs/diy-tag-style/README.md）：
 * 打包为 JSON（单元素数组 [{ name, code, ...元数据 }]，与 dataSource 合并格式同构），
 * 附带以固定样例场景渲染的正方形头像作缩略图（tagStyle/avatar.ts）。
 * 头像渲染失败 = 脚本不可用，直接中止上传并抛错（调用方展示错误信息）。
 * 同名资源的 preflight 与覆盖确认由宿主注入的上传器负责。
 */
export async function uploadTagStyleAsResource(
    entry: Pick<TagStyleResource, 'name' | 'code' |
        'copyrightOwner' | 'license' | 'caveats' | 'summary' | 'description'>
): Promise<UserFileResourceUploadResult> {
    const uploader = getUserFileUploader()
    if (!uploader)
        return 'failed'
    const thumb = await renderTagStyleAvatarBlob(entry.code) ?? undefined
    const { name, code, ...meta } = entry
    const file = new Blob(
        [JSON.stringify([{ name, code, ...meta }], null, 2)],
        { type: 'application/json' })
    const displayName = entry.name?.trim() || '未命名文本标签样式'
    try {
        return await uploader({
            file,
            fileName: 'tagStyle.json',
            thumb,
            displayName,
            type: 'tagStyle'
        })
    } catch (e) {
        console.error('上传文本标签样式资源失败', e)
        return 'failed'
    }
}
