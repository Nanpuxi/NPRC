// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";

/**
 * 资源类栏目的访问屏蔽，三个栏目各一个 ref（互不影响，宿主可分别判定）：
 * - iconAccessNotice：“文本标签图标”栏目
 * - dataSourcesAccessNotice：“数据源”栏目
 * - uploadAccessNotice：“线路样式”导入/导出侧栏的“上传资源”页
 * 值为“为什么屏蔽”的提示文案：传入即屏蔽并原样显示，undefined 表示不屏蔽。
 * 文案由宿主给出是因为“凭什么挡住用户”本就是宿主的权限判定（如“浏览模式且不是所有者”），
 * 各栏目可以各不相同。
 * 只由 loadSaveIntoEditor 每次赋值——不能进 resetDerivedStores/relaunchDerivedStores，
 * 那两条路径在 undo/stash 时也会跑，屏蔽状态不该随撤销重做变动。
 */
export const useResourceAccessStore = defineStore('resourceAccess', ()=>{
    const iconAccessNotice = ref<string>()
    const dataSourcesAccessNotice = ref<string>()
    const uploadAccessNotice = ref<string>()
    return { iconAccessNotice, dataSourcesAccessNotice, uploadAccessNotice }
})
