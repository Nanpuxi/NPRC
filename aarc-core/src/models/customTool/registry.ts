// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 自定义工具注册表（docs/diy-custom-tool/README.md）。
 * 对齐 staStyle 注册表先例：存档内 customTools 条目的注册 key 为派生 key
 * （customToolRegistryKeyOf(entryId) = `res:{条目id}`），与脚本自报 id 解耦。
 * 沙箱工具经 createSandboxedCustomTool（sandboxHost.ts）加载并注册。
 */
const registry = new Map<string, CustomTool>()

/** 注册表版本：注册/注销自增（未来级联/缓存 memo 以此失效） */
let version = 0
export function customToolRegistryVersion(): number {
    return version
}

/** 存档内 customTools 条目 id → 注册表 key（派生 key，避免脚本自报 id 互撞） */
export function customToolRegistryKeyOf(entryId: number): string {
    return `res:${entryId}`
}

/** 宿主侧自定义工具的最小抽象（批次 A：握手元数据 + 状态；批次 B 扩展能力面） */
export interface CustomTool {
    /** 注册表 key（派生 key `res:{条目id}`），与脚本自报 id 解耦 */
    readonly id: string
    readonly displayName: string
    state: 'loading' | 'ready' | 'errored'
    errorMessage?: string
    dispose(): void
}

export function registerCustomTool(tool: CustomTool){
    registry.set(tool.id, tool)
    version++
}

export function unregisterCustomTool(id: string){
    if(registry.delete(id))
        version++
}

export function listCustomTools(): CustomTool[] {
    return [...registry.values()]
}

export function getCustomTool(id?: string): CustomTool | undefined {
    return id === undefined ? undefined : registry.get(id)
}
