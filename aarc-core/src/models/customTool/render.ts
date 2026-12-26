// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { CvsContext } from "../cvs/common/cvsContext"
import { replayRecInstructions } from "../cvs/recordCanvas/adapters"
import { useCustomToolStore } from "../stores/customToolStore"
import { getActiveToolFrameContext, getActiveToolLiveState, getToolData, getToolDataFresh, getToolFrameContext } from "./collect"
import { toolDataEpoch } from "./epoch"
import { listCustomTools } from "./registry"
import { SandboxedCustomTool } from "./sandboxHost"
import { CustomToolLayer } from "./types"

/**
 * 自定义工具的渲染接线（docs/diy-custom-tool/README.md §4.2/批次 C、§11）。
 * renderMainCvs 在各锚点边界调用 renderCustomToolsAt：注册表稳定序遍历，
 * 回放声明了本锚点的工具的录制（recordCanvas 三件套，字符串 paint 恒等解析，
 * save/restore 隔离由回放器负责）。miss（录制未到达）当帧不画，到达后经
 * onUpdate 触发非编辑重绘补回；导出帧（exporting 进缓存键）由
 * prepareCustomToolsForExport 预热排空。
 * §11 activeOverlay：renderActiveToolsAt 由 activeCvs 每 50ms tick 调用，
 * 只回放最近一份录制（命中零往返）；liveKey（实时签名：epoch+frame+values+
 * 拖动坐标指纹）变化才重新请求，数据现收（绕开 epoch 缓存，拖动中 save
 * 实时改但 epoch 不 bump）。该锚点不进导出。
 */

/** 字符串 paint 的恒等解析器（工具 v1 不支持 ColorRef 语义引用） */
function resolvePaint(p: unknown): string {
    return p as string
}

/**
 * 回放指定锚点的全部工具录制。每帧每锚点由 renderMainCvs 调用；
 * 无工具声明本锚点时零开销（仅一次注册表扫描）。
 */
export function renderCustomToolsAt(layer: CustomToolLayer, ctx: CvsContext) {
    const store = useCustomToolStore()
    for(const tool of listDrawableToolsAt(layer)){
        const intrs = tool.getDrawRecording(
            getToolData(tool.needs),
            getToolFrameContext(),
            store.valuesOf(tool.id))
        if(intrs && intrs.length > 0)
            replayRecInstructions(intrs, ctx, resolvePaint)
    }
}

/**
 * §11：回放 activeOverlay 锚点工具到 activeCvs（由 activeCvsDispatcher 每
 * 50ms 调用）。每 tick 同步回放最近录制；实时签名变化时积累一次重新请求
 * （miss 当 tick 不画，到达后下一 tick 自动上屏）。
 */
export function renderActiveToolsAt(ctx: CvsContext) {
    const store = useCustomToolStore()
    for(const tool of listActiveOverlayTools()){
        const frame = getActiveToolFrameContext()
        const values = store.valuesOf(tool.id)
        const liveKey = `${toolDataEpoch()}|${JSON.stringify(frame)}|${JSON.stringify(values)}|${JSON.stringify(getActiveToolLiveState())}`
        const intrs = tool.getDrawRecording(getToolDataFresh(tool.needs), frame, values, liveKey)
        if(intrs && intrs.length > 0)
            replayRecInstructions(intrs, ctx, resolvePaint)
    }
}

/** 是否存在可绘制的 activeOverlay 工具（activeCvsDispatcher 的空转短路条件用） */
export function hasActiveOverlayTools(): boolean {
    //注册表本身非响应式：借 customToolStore.statuses 建立依赖——工具加载/状态
    //变化都经 setStatus 反映到 statuses（push 或整项替换），逐项读 state 使
    //两种变更都被追踪；否则 noNeedActiveCvs 的 computed 在工具加载后不重算，
    //active 层会被持续隐藏、钩子永远没有绘制机会
    const statuses = useCustomToolStore().statuses
    const stateDeps = statuses.map(s => `${s.key}:${s.state}`)
    void stateDeps
    return listActiveOverlayTools().length > 0
}

/** 声明了 activeOverlay 锚点的可绘制工具（注册表稳定序；errored/无 draw 已过滤） */
function listActiveOverlayTools(): SandboxedCustomTool[] {
    const out: SandboxedCustomTool[] = []
    for(const t of listCustomTools()){
        if(t instanceof SandboxedCustomTool && t.layer === 'activeOverlay' && t.state === 'ready' && t.canDraw)
            out.push(t)
    }
    return out
}

/** 声明了指定锚点的可绘制工具（注册表稳定序；errored/无 draw 已过滤） */
function listDrawableToolsAt(layer: CustomToolLayer): SandboxedCustomTool[] {
    const out: SandboxedCustomTool[] = []
    for(const t of listCustomTools()){
        if(t instanceof SandboxedCustomTool && t.layer === layer && t.state === 'ready' && t.canDraw)
            out.push(t)
    }
    return out
}

/** 可绘制工具全集（导出预热用）：声明了合法锚点 + ready + canDraw（§11：排除 activeOverlay——该锚点只在 activeCvs 回放，不进导出帧） */
export function listDrawableSandboxedTools(): SandboxedCustomTool[] {
    const out: SandboxedCustomTool[] = []
    for(const t of listCustomTools()){
        if(t instanceof SandboxedCustomTool && t.layer !== undefined && t.layer !== 'activeOverlay' && t.state === 'ready' && t.canDraw)
            out.push(t)
    }
    return out
}
