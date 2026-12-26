// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * StaCanvas 双适配器与回放器：实现已下沉至 models/cvs/recordCanvas/adapters.ts
 * （2026-10-28 批次 A 领域无关层下沉，docs/diy-tag-style/README.md §4.1），
 * 本文件保留 StaXxx 别名转发（泛型参数钉死为 StaPaint，与原非泛型签名等价），
 * 消费方路径与命名不变。
 */

import { CvsContext } from "../common/cvsContext"
import {
    RecCanvasExecutor, RecCanvasRecorder, isRecGradientHandle,
    noopRecCanvas, playRecInstructions, replayRecInstructions
} from "../recordCanvas/adapters"
import { StaCanvas, StaInstruction, StaPaint, StaPaintResolver } from "./types"

/**
 * 执行适配器：把 StaCanvas 调用同步直连到 CvsContext，零录制开销。
 * 内置 default 样式的点级路径使用（文档 4.1"双适配器"）。
 */
export type StaCanvasExecutor = RecCanvasExecutor<StaPaint>
export const StaCanvasExecutor = RecCanvasExecutor as unknown as
    new (ctx: CvsContext, resolve: StaPaintResolver) => StaCanvasExecutor

/**
 * 录制适配器：把 StaCanvas 调用录为指令数组。
 * cluster 级路径用它按槽缓冲（链接层要插在槽位之间，必须延迟到对应 pass 回放）。
 */
export type StaCanvasRecorder = RecCanvasRecorder<StaPaint>
export const StaCanvasRecorder = RecCanvasRecorder as unknown as
    new () => StaCanvasRecorder

/** 回放器：按序原样回放到 CvsContext，颜色引用逐帧解析（save/restore 包裹） */
export function replayStaInstructions(intrs: StaInstruction[], ctx: CvsContext, resolve: StaPaintResolver){
    replayRecInstructions(intrs, ctx, resolve)
}

/** 把指令列表回放到 StaCanvas（recorder 的逆变换）：颜色引用不解析、原样传递 */
export function playStaInstructions(intrs: StaInstruction[], canvas: StaCanvas){
    playRecInstructions(intrs, canvas)
}

/** 吞掉一切调用的 StaCanvas（defer 槽补画时非 defer 槽的占位，见 sandboxHost.ts） */
export const noopStaCanvas: StaCanvas = noopRecCanvas

/** 渐变句柄判定（脚本侧唯一合法来源是 createLinearGradient/createRadialGradient） */
export const isStaGradientHandle = isRecGradientHandle
