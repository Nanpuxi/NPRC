// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * selectionStore 等 store 在 setup 时注册全局键盘监听，
 * node 测试环境提供最小 document 桩（在使用这些 store 的测试文件顶部调用）
 */
const fakeCanvases = new Map<string, CanvasRenderingContext2D>()
/** lab 驱动注册 fake canvas：document.getElementById(id) 返回其 2d 上下文，
 * 使生产经 DOM 取画布的路径（如 envStore.rerender 触发的无 ctx 渲染）在 headless 可用 */
export function registerFakeCanvas(id: string, ctx2d: CanvasRenderingContext2D) {
    fakeCanvases.set(id, ctx2d)
}

export function ensureDomStub() {
  if (typeof document === 'undefined') {
    (globalThis as Record<string, unknown>).document = {
      addEventListener: () => {},
      //bgRefImgStore 的 watcher 会 getElementById 找 img 元素；node 端返回 null
      //即走"无元素"分支（跳过 onload 挂接），不阻断渲染；lab 驱动注册的 fake canvas
      //查表返回 { getContext } 元素（useCvs 经 getElementById→getContext 取 2d 上下文）
      getElementById: (id: string) => {
        const ctx2d = fakeCanvases.get(id)
        return ctx2d ? { getContext: () => ctx2d } : null
      },
    }
  }
}
