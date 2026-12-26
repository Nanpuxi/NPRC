// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 沙箱样式 drawImage 的图片缓存：实现已下沉至 models/cvs/recordCanvas/imgCache.ts
 * （2026-10-28 批次 A 领域无关层下沉，docs/diy-tag-style/README.md §4.1），
 * 本文件仅保留 StaXxx 别名转发，消费方路径与命名不变。
 */

export {
    setRecImageLoader as setStaImageLoader,
    onRecImageReady as onStaImageReady,
    getRecImage as getStaImage,
    clearRecImageCache as clearStaImageCache
} from "../recordCanvas/imgCache"
export type { RecImageLoader as StaImageLoader } from "../recordCanvas/imgCache"
