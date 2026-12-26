// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { compressImage } from "@aurouscia/image-compress"

/**
 * 自定义工具的资源头像（docs/diy-custom-tool/README.md §7 批次 D 剩余）。
 * 与 staStyle 不同，工具无法以固定方式自渲染头像——由创作者选择一张图片
 * （UI 引导其选接近正方形的），此处用 objectFit 'cover' 均等裁剪为正方形
 * （上下或左右多出部分对称丢弃）并压缩到资源头像尺寸（与 staStyle 的
 * staStyleAvatarSize 同档），输出 webp。
 * 本模块仅被管理 UI 组件引用（浏览器环境）；node 测试不进入此依赖链。
 */

/** 资源头像边长（像素）：与 staStyle 头像同档 */
export const customToolAvatarSize = 256

/**
 * 把用户选择的图片文件裁剪为正方形并压缩到头像尺寸。
 * @returns webp Blob（方形，边长 customToolAvatarSize）
 */
export async function customToolAvatarFromImageFile(image: Blob): Promise<Blob> {
    const { blob } = await compressImage(image, {
        width: customToolAvatarSize,
        height: customToolAvatarSize,
        objectFit: 'cover',
        type: 'image/webp',
        quality: 0.7
    })
    return blob
}
