// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'

/**
 * 应用唯一 pinia 实例（main.ts 安装）。
 * 组件外的模块代码（无注入上下文，useStore 回落全局 activePinia）应显式传入
 * 本实例：全局 activePinia 可能被临时 pinia（如样式头像渲染）短暂替换，
 * 不传可能拿到错误 pinia 上的另一个 store 实例。
 */
export const appPinia = createPinia().use(piniaPluginPersistedstate)
