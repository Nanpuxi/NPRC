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
import { ref } from 'vue';
import foldIcon from 'aarc-core/assets/ui/fold.svg';

const show = ref(false)
</script>

<template>
<div class="toolItem">
    <div class="toolMain">
        <div class="toolControls">
            <slot></slot>
        </div>
        <div class="toolFold" :class="{shown: show}" @click="show = !show">
            <img :src="foldIcon"/>
        </div>
    </div>
    <div v-if="show" class="toolExplain">
        <slot name="explain"></slot>
    </div>
</div>
</template>

<style scoped lang="scss">
.toolItem{
    border-bottom: 1px solid #ddd;
    padding: 12px;
}
.toolMain{
    display: flex;
    align-items: center;
    gap: 8px;
}
.toolControls{
    flex-grow: 1;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 3px;
}
.toolFold{
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    cursor: pointer;
    user-select: none;
    img{
        width: 100%;
        height: 100%;
        transform: rotate(90deg);
    }
    &.shown img{
        transform: rotate(0deg);
        filter: brightness(0);
    }
}
.toolExplain{
    margin-top: 8px;
    border-top: 1px dashed #ddd;
    padding-top: 8px;
}
</style>
