// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * core 自有的宿主 API 形状声明。
 * 仅保留 core 实际需要读写的字段，是 web 侧 apiGenerated.ts（NSwag 生成）
 * 同名类型的字段子集（投影）；兼容性由 TS 结构化类型在注入/接线点静态验证：
 * - interface：生成类型字段更多，可赋给此处的窄形状；若 core 用到的字段
 *   在后端 DTO 中被删改，App.vue 等注入点会编译报错
 * - 数值 enum：TS 允许 number 与数值 enum 互赋，两份同成员声明天然兼容
 */

/** SaveDto 投影：core 仅在导出文件名中取存档名 */
export interface SaveDto {
    name?: string | undefined;
}

/** UserFileDto 投影：core 仅在收藏取用时取 id、显示名与原图地址（固定链接 url 由宿主另行提供，见 userFileFavoriteStore） */
export interface UserFileDto {
    id?: number | undefined;
    displayName?: string | undefined;
    urlOriginal?: string | undefined;
}
