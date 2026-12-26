<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script lang="ts" setup>
import { ref, watch } from 'vue';
import foldIcon from 'aarc-core/assets/ui/fold.svg';

const props = defineProps<{
    title: string,
    special?: boolean,
    defaultShow?: boolean,
    noTitle?: boolean
}>()
const emit = defineEmits<{
    (e: 'show'):void,
    (e: 'hide'):void
}>()

const show = ref(props.defaultShow??false);

watch(()=>show.value, (newVal)=>{
    if(newVal){
        emit('show')
    }else{
        emit('hide')
    }
})
</script>

<template>
<div class="configSection">
    <h2 v-if="!noTitle" :class="{sectorShown:show}" @click="show = !show">
        <div class="shownStatusIcon">
            <img :src="foldIcon"/>
        </div>
        <div :class="{special}">{{ title }}</div>
    </h2>
    <slot v-if="show"></slot>
</div>
</template>