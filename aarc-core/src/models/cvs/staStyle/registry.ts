// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { shallowRef } from "vue"
import { StationStyle } from "./types"
import { defaultStaStyle } from "./defaultStaStyle"

/**
 * 样式注册表：default 永驻；未注册/未设置的 id 回退 default（文档 4.1/4.2）。
 * 存档级样式选择为 `config.staStyleChain`（样式链，workers 经 chain.ts 取用）；
 * 点级覆盖（ControlPoint.staStyle，开放问题 7.1）属二期。
 * 沙箱样式经 createSandboxedStaStyle（sandboxHost.ts）加载并注册。
 * 资源化后注册 key 为派生 key（staStyleRegistryKeyOf），与脚本自报 id 解耦，
 * 见 docs/resources/StaStyle变为资源.md 决策 3。
 */
const registry = new Map<string, StationStyle>()
registry.set(defaultStaStyle.id, defaultStaStyle)

/** 注册表版本：注册/注销自增——级联决议 memo（cascadeRuntime）以此失效。
 *  必须是响应式源（shallowRef）：面板 computed（参数声明并集/级联预览）间接读本
 *  版本号建立依赖，沙箱样式异步加载完成注册时面板须同步重算（渲染路径逐帧命令式
 *  取用不受影响） */
const version = shallowRef(0)
export function staStyleRegistryVersion(): number {
    return version.value
}

/** 录制新鲜度版本（2026-12-08，参数行接管标注）：任一样式录制到达/图片解码
 *  补录/出错降级时由 sandboxHost bump——认领探针（peekPointClaim）读录制缓存，
 *  面板的接管状态标注借此响应式刷新（注册表版本只在注册/注销时变，覆盖不到
 *  录制到达） */
const recsVersion = shallowRef(0)
export function staStyleRecsVersion(): number {
    return recsVersion.value
}
export function bumpStaStyleRecsVersion(){
    recsVersion.value++
}

/** 存档内 staStyles 条目 id → 注册表 key（派生 key，避免脚本自报 id 互撞/撞 default） */
export function staStyleRegistryKeyOf(entryId: number): string {
    return `res:${entryId}`
}

export function registerStaStyle(style: StationStyle){
    if(style.id === defaultStaStyle.id){
        console.warn('[staStyle] 拒绝注册与 default 相同的样式 id')
        return
    }
    registry.set(style.id, style)
    version.value++
}

/** 注销样式（default 不可注销）；注销后引用该 id 的存档回退 default */
export function unregisterStaStyle(id: string){
    if(id === defaultStaStyle.id)
        return
    if(registry.delete(id))
        version.value++
}

export function listStaStyles(): StationStyle[] {
    return [...registry.values()]
}

export function getStaStyle(id?: string): StationStyle {
    return (id === undefined ? undefined : registry.get(id)) ?? defaultStaStyle
}
