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
import { useBrowserInfoStore } from 'aarc-core/app/globalStores/browserInfo';

// 线路/地形列表底部的搜索提示行；点击“搜索功能”按平台弹出快捷键提示
defineProps<{
    /** 提示文案中寻找的对象（线路/地形） */
    target: string
}>()

function hintClick(){
    const isMobile = useBrowserInfoStore().isMobile
    window.alert(isMobile
        ? '请点击编辑器右下角的放大镜图标'
        : '请使用 ctrl+F 或 cmd+F 开始搜索')
}
</script>

<template>
    <p class="searchHintRow">
        可使用<span class="searchHintLink" @click="hintClick">搜索功能</span>寻找{{ target }}
    </p>
</template>

<style scoped lang="scss">
/* 根元素故意用 p 而非 div：.arrangeableList 的全局 .lines>div 会把每个
   div 子项渲染成白底卡片（60px 高），p 不受其影响 */
.searchHintRow{
    text-align: center;
    font-weight: bold;
    font-size: 14px;
    color: #999;
    margin: 0px;
    padding: 4px 0px;
    flex-shrink: 0;
    .searchHintLink{
        text-decoration: underline;
        cursor: pointer;
    }
}
</style>
