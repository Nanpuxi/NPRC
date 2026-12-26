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
import { Line } from 'aarc-core/models/save';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { AuColorPickerPresetsNested } from '@aurouscia/au-color-picker';
import { CSSProperties, ref, useTemplateRef, watch } from 'vue';
import { useColorPresetNames } from '../sideList/shared/useColorPresetNames';

const envStore = useEnvStore()
const picker = useTemplateRef('picker')
const props = defineProps<{
    line:Line,
    zIndex?:number,
    entryStyles?:CSSProperties
}>()

const { getPresetNameByEnum, getPresetEnumByName, presets } = useColorPresetNames()

const colorPreNameSelected = ref<string>()
function initPreName(){
    colorPreNameSelected.value = getPresetNameByEnum(props.line.colorPre)
}
initPreName() //组件创建时初始化一次（不能在beforeMount中调用，否则会触发重新渲染）
watch(()=>props.line.id, initPreName) //线路更换时初始化一次

watch(()=>colorPreNameSelected.value, (presetName:string|undefined)=>{
    props.line.colorPre = getPresetEnumByName(presetName)
})
defineExpose({
    close:()=>picker.value?.closePanel()
})
</script>

<template>
    <AuColorPickerPresetsNested
        v-model="line.color"
        v-model:model-value-selected-preset="colorPreNameSelected"
        :presets="presets"
        :show-package-name="true"
        :entry-respond-delay="1"
        ref="picker" :panel-base-z-index="zIndex"
        :panel-click-stop-propagation="true"
        :entry-styles="entryStyles"
        @done="envStore.lineInfoChanged(line)"
        ></AuColorPickerPresetsNested>
</template>