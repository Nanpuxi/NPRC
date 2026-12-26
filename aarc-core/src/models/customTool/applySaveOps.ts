// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useResetterStore } from "aarc-core/models/stores/utils/resetterStore"
import { useMainCvsDispatcher } from "../cvs/dispatchers/mainCvsDispatcher"
import { bumpToolDataEpoch } from "./epoch"
import { validateToolSaveOps } from "./validate"

/**
 * saveOps 应用通路（docs/diy-custom-tool/README.md §5.3，调研结论 §2.3 的推荐路径）：
 * 校验（任一非法整体拒绝）→ 一次任务内原地 patch（保留元素引用与 id——id 稳定是
 * 协作 diff 粒度的命门）→ resetDerivedStores + relaunchDerivedStores（保守失效，
 * 代价是结束当前编辑态）→ 恰好一次带回调渲染（undo 一步撤销 + collab op 捕获
 * 免费获得）。
 *
 * 触发纪律：本函数只有按钮 action 处理流程一个调用点（§5.3 拍板），draw/emitFile
 * 通道不可达。
 */

/** 可注入的副作用依赖（测试注入假实现；生产用 defaultApplySaveOpsDeps） */
export interface ApplySaveOpsDeps {
    /** resetDerivedStores：清空派生数据缓存并结束编辑态 */
    reset(): void
    /** relaunchDerivedStores：重建 icon/样式加载器与画布块 */
    relaunch(): Promise<void>
    /** 恰好一次带回调渲染：undo 压栈 + 协作 op 捕获 + 渲染 */
    render(): void
}

export function defaultApplySaveOpsDeps(): ApplySaveOpsDeps {
    return {
        reset: () => useResetterStore().resetDerivedStores(),
        relaunch: () => useResetterStore().relaunchDerivedStores(),
        render: () => useMainCvsDispatcher().renderMainCvs({})
    }
}

function findById<T extends { id: number }>(arr: T[] | undefined, id: number): T | undefined {
    return arr?.find(x => x.id === id)
}

/**
 * 应用 saveOps（已校验/未校验均可——本函数是校验的唯一入口之后的唯一应用入口）。
 * 成功返回应用的操作数；任何一步失败抛错且 save 未被修改（引用存在性预检保证原子性）。
 */
export async function applyCustomToolSaveOps(ops: unknown, deps?: ApplySaveOpsDeps): Promise<number> {
    const saveStore = useSaveStore()
    const save = saveStore.save
    if(!save)
        throw new Error('当前没有已装载的存档')
    const { ops: validOps, error } = validateToolSaveOps(ops)
    if(error)
        throw new Error(error)
    // 引用存在性预检：缺失即整体拒绝（不部分应用）
    for(const [i, op] of validOps.entries()){
        const el = op.target === 'point' ? findById(save.points, op.id)
            : op.target === 'line' ? findById(save.lines, op.id)
            : op.target === 'lineGroup' ? findById(save.lineGroups, op.id)
            : findById(save.textTags, op.id)
        if(!el)
            throw new Error(`saveOps[${i}]：找不到 ${op.target} id=${op.id}`)
    }
    const d = deps ?? defaultApplySaveOpsDeps()
    // 一次任务内原地 patch：保留元素对象引用与 id（协作 keyed diff 依赖 id 稳定）
    for(const op of validOps){
        const el = op.target === 'point' ? findById(save.points, op.id)
            : op.target === 'line' ? findById(save.lines, op.id)
            : op.target === 'lineGroup' ? findById(save.lineGroups, op.id)
            : findById(save.textTags, op.id)
        if(el)
            Object.assign(el, op.patch)
    }
    // 保守缓存失效：派生数据全量重建（含结束编辑态）
    d.reset()
    await d.relaunch()
    // 数据已真实变化：先 bump 数据代际（工具快照即刻过期），再提交渲染
    bumpToolDataEpoch()
    d.render()
    return validOps.length
}
