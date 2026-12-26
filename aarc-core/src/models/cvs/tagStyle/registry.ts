// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { shallowRef } from "vue"
import { TagStyle } from "./types"
import { defaultTagStyle } from "./defaultTagStyle"

/**
 * 文字标签样式注册表（docs/diy-tag-style/README.md）：default 永驻；
 * 未注册/未设置的 id 回退 default（对齐 staStyle/registry.ts 语义）。
 * 存档级样式选择为 `config.tagStyleChain`（样式链，workers 经 chain.ts 取用）；
 * 沙箱样式由 sandboxHost.createSandboxedTagStyle 加载后注册进来
 */
const registry = new Map<string, TagStyle>()
registry.set(defaultTagStyle.id, defaultTagStyle)

/** 注册表版本（级联 memo 的失效输入之一，对标 staStyleRegistryVersion）：注册/注销即 bump。
 *  必须是响应式源（shallowRef）：面板 computed（TextTagOptions/LineOptions/LineGroupConfig
 *  的参数声明并集与级联预览）经 getTagStyle* 间接读本版本号建立依赖——沙箱样式异步
 *  加载完成注册时，若无响应式通知，面板会永远停留在加载中的决议（渲染路径逐帧
 *  命令式取用不受影响，曾因此出现"画布已是线路样式、面板仍显示全局参数"的不一致） */
const version = shallowRef(0)
export function tagStyleRegistryVersion(): number {
    return version.value
}

/** 录制新鲜度版本（2026-12-08，参数行接管标注）：任一样式录制到达/图片解码
 *  补录/出错降级时由 sandboxHost bump——认领探针（peekTagClaim）读录制缓存，
 *  面板的接管状态标注借此响应式刷新（注册表版本只在注册/注销时变，覆盖不到
 *  录制到达） */
const recsVersion = shallowRef(0)
export function tagStyleRecsVersion(): number {
    return recsVersion.value
}
export function bumpTagStyleRecsVersion(){
    recsVersion.value++
}

/** 存档内 tagStyles 条目 id → 注册表 key（派生 key，避免脚本自报 id 互撞/撞 default；对齐 staStyleRegistryKeyOf） */
export function tagStyleRegistryKeyOf(entryId: number): string {
    return `res:${entryId}`
}

export function registerTagStyle(style: TagStyle){
    if(style.id === defaultTagStyle.id){
        console.warn('[tagStyle] 拒绝注册与 default 相同的样式 id')
        return
    }
    registry.set(style.id, style)
    version.value++
}

/** 注销样式（default 不可注销）；注销后引用该 id 的存档回退 default。
 *  仅在确有删除时 bump 版本（对齐 staStyle/registry.ts 语义） */
export function unregisterTagStyle(id: string){
    if(id === defaultTagStyle.id)
        return
    if(registry.delete(id))
        version.value++
}

export function listTagStyles(): TagStyle[] {
    return [...registry.values()]
}

export function getTagStyle(id?: string): TagStyle {
    return (id === undefined ? undefined : registry.get(id)) ?? defaultTagStyle
}
