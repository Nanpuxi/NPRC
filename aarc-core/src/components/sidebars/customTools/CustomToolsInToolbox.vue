<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script setup lang="ts">
import { computed } from 'vue';
import CustomToolSection from './CustomToolSection.vue';
import { useCustomToolStore } from 'aarc-core/models/stores/customToolStore';

/**
 * 工具箱（ToolBox）底部的自定义工具区（docs/diy-custom-tool/README.md §7，
 * 2026-11-18 修订：不另设设置栏目，每个已加载工具直接占一个 ConfigSection
 * 折叠区域，追加在工具箱既有折叠区之后）。条目取 store.statuses（响应式，
 * 加载/重载/移除随 ensureAllLoaded 自动更新）；无工具时整区不渲染。
 */

const toolStore = useCustomToolStore()
const entries = computed(() => toolStore.statuses)
</script>

<template>
<div v-if="entries.length > 0" class="customToolsInToolbox">
    <CustomToolSection v-for="e in entries" :key="e.key" :tool-key="e.key"/>
</div>
</template>

<style scoped lang="scss">
.customToolsInToolbox{
    display: flex;
    flex-direction: column;
    gap: 8px;
}
</style>
