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
import { ref, useTemplateRef, watch } from 'vue';
import { AuColorPicker } from '@aurouscia/au-color-picker';
import type { ColorLine } from './colorSetAuthoringModel';
import { colorToHex } from './colorSetAuthoringModel';

const props = defineProps<{ line: ColorLine }>();
const picker = useTemplateRef('picker');

// 取色器的模型值必须是合法 hex；空色/非 hex 颜色（rgb() 等）仅回退显示为黑色
const hex = ref(colorToHex(props.line.color ?? '') ?? '#000000');
watch(() => props.line.color, (c) => {
    const h = colorToHex(c ?? '');
    if (h && h.toLowerCase() !== hex.value.toLowerCase())
        hex.value = h;
});

/** 面板关闭（done）时把选中的 hex 写回行数据 */
function apply() {
    props.line.color = hex.value;
}

// 宿主在容器上统一调用 close() 实现"点击外部关闭面板"（与 aarc-core 同款用法）
defineExpose({ close: () => picker.value?.closePanel() });
</script>

<template>
    <span class="colorLineEditor" title="取色">
        <AuColorPicker v-model="hex" ref="picker" :pos="'left'"
            :panel-click-stop-propagation="true" :entry-respond-delay="1"
            @done="apply"></AuColorPicker>
    </span>
</template>

<style scoped lang="scss">
.colorLineEditor {
    display: inline-flex;
    flex-shrink: 0;
}
</style>
