// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * apiGenerated.ts（NSwag 生成）与 core 侧 aarc-core/models/types/apiShapes.ts（字段子集投影）
 * 之间的编译期兼容性断言（decoupling-step17.md 工作包 A）。
 *
 * 纯类型文件，无运行时代码。后端 DTO 发生影响 core 的形状漂移时，
 * 此处在 type-check 阶段直接报错，而不依赖注入点恰好走到。
 *
 * 方向说明：
 * - AssertAssignableTo<Core, Gen>：生成类型必须可赋给 core 投影（生成 ⊇ 投影），
 *   覆盖 SaveDto（App.vue initSaveInfoProvider）、UserFileDto（UserFileFavorites.vue onFavoriteFileSelected）
 */

import type { SaveDto as GenSaveDto, UserFileDto as GenUserFileDto } from "./apiGenerated";
import type { SaveDto as CoreSaveDto, UserFileDto as CoreUserFileDto } from "aarc-core/models/types/apiShapes";

type AssertAssignableTo<Target, Source extends Target> = Source

export type SaveDtoAssert = AssertAssignableTo<CoreSaveDto, GenSaveDto>
export type UserFileDtoAssert = AssertAssignableTo<CoreUserFileDto, GenUserFileDto>
