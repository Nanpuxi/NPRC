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
import { onBeforeUnmount, onMounted, ref } from 'vue';
import RecentUpdates from './RecentUpdates.vue';

const innerRef = ref<HTMLElement>();
// 折叠状态不持久化：刷新后总是回到折叠态
const expanded = ref(false);
const collapsible = ref(false);

function maxCollapsedHeightPx() {
    return window.innerHeight * 0.5;
}

function measure() {
    const el = innerRef.value;
    if (!el) return;
    collapsible.value = el.scrollHeight > maxCollapsedHeightPx() + 1;
}

let ro: ResizeObserver | undefined;
onMounted(() => {
    ro = new ResizeObserver(measure);
    if (innerRef.value) ro.observe(innerRef.value);
    window.addEventListener('resize', measure);
    measure();
});
onBeforeUnmount(() => {
    ro?.disconnect();
    window.removeEventListener('resize', measure);
});
</script>

<template>
<div class="recent-updates-collapsible">
    <div class="clamp" :class="{ collapsed: collapsible && !expanded }">
        <div ref="innerRef">
            <RecentUpdates></RecentUpdates>
        </div>
        <div v-if="collapsible && !expanded" class="fadeMask"></div>
    </div>
    <button v-if="collapsible" class="lite expandBtn" @click="expanded = !expanded">
        {{ expanded ? '收起▲' : '查看全部▼' }}
    </button>
</div>
</template>

<style scoped lang="scss">
.recent-updates-collapsible{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    max-width: 700px;
    margin: auto;
}
.clamp{
    position: relative;
    width: 100%;
    &.collapsed{
        max-height: 50vh;
        overflow: hidden;
    }
}
.fadeMask{
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 80px;
    background: linear-gradient(to bottom, transparent, white);
    pointer-events: none;
}
.expandBtn{
    border: none;
    cursor: pointer;
}
</style>
