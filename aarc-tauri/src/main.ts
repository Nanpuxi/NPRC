// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import App from './App.vue'
import './styles/styles.scss'
import '@aurouscia/au-color-picker/style.css'
import { configureCore } from 'aarc-core/app/coreConfig'
import { initFileSaver, initSaveInfoProvider } from 'aarc-core/components/sidebars/export/composables/useImageExport'
import { isTauri } from '@tauri-apps/api/core'
import { tauriFileSaver } from './fileSaver'
import { saveStorage } from './saves/saveStorage'

// 把宿主环境变量注入 core（core 不直接读 import.meta.env）
// minimal 阶段只注入 apiUrlBase，其余留 undefined
configureCore({
    apiUrlBase: import.meta.env.VITE_ApiUrlBase
})

// tauri 内 webview 的浏览器下载不可靠：注入原生"另存为"+写盘实现
//（浏览器 dev 模式下 isTauri() 为 false，保持 core 的 <a download> 兜底）
if (isTauri())
    initFileSaver(tauriFileSaver)

// 存档信息提供者：core 导出图片时用存档名命名文件（存档 id 为数值字符串，见 saves/saveStorage.ts）
initSaveInfoProvider(async (saveId) => {
    const entry = (await saveStorage.list()).find(x => x.id === String(saveId))
    return entry ? { name: entry.name } : undefined
})

// 检测滚动条类型：经典滚动条占用布局宽度（Windows），overlay 滚动条不占（macOS 默认、安卓/iOS）。
// scrollbar-gutter 对 overlay 滚动条无效，CSS 里按 html.overlay-scrollbar 做补偿
const probe = document.createElement('div')
probe.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll'
document.body.appendChild(probe)
if (probe.offsetWidth - probe.clientWidth === 0)
    document.documentElement.classList.add('overlay-scrollbar')
probe.remove()

const pinia = createPinia().use(piniaPluginPersistedstate)
createApp(App).use(pinia).mount('#app')
