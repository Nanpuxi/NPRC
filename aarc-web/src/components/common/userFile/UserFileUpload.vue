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
import { UserFileType } from '@/app/com/apiGenerated';
import ImageUpload from './ImageUpload.vue';
import GenericFileUpload from './GenericFileUpload.vue';

const props = defineProps<{
    type: UserFileType;
    onSuccess?: () => void;
}>();

const imageUploadRef = ref<InstanceType<typeof ImageUpload>>();
const genericFileUploadRef = ref<InstanceType<typeof GenericFileUpload>>();

function open() {
    if (props.type === UserFileType.Icon) {
        imageUploadRef.value?.open();
    } else {
        genericFileUploadRef.value?.open();
    }
}

function close() {
    if (props.type === UserFileType.Icon) {
        imageUploadRef.value?.close();
    } else {
        genericFileUploadRef.value?.close();
    }
}

defineExpose({ open, close });
</script>

<template>
    <ImageUpload ref="imageUploadRef" :on-success="onSuccess" />
    <GenericFileUpload ref="genericFileUploadRef" :type="type" :on-success="onSuccess" />
</template>
