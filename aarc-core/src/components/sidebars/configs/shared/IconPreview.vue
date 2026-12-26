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
import { TextTagIconData } from 'aarc-core/models/stores/iconStore';

const props = defineProps<{data?:TextTagIconData}>();
</script>

<template>
<div class="iconPreview" v-if="props.data">
    <img v-if="props.data.status=='loaded' && props.data.img?.src" :src="props.data.img?.src"/>
    <div v-else-if="props.data.status=='loading'" class="previewNote">检查中…</div>
    <div v-else class="previewErr">{{ props.data.errmsg ?? '加载失败' }}</div>
</div>
</template>

<style scoped lang="scss">
.iconPreview{
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    img{
        width: 44px;
        height: 44px;
        object-fit: contain;
    }
    .previewNote{
        color: #666;
        font-size: 13px;
    }
    .previewErr{
        color: red;
        font-size: 13px;
    }
}
</style>
