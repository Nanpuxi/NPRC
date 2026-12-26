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
import { AuColorPicker } from '@aurouscia/au-color-picker';
import { clamp } from 'aarc-core/utils/lang/clamp';
import {
    StyleParamDecl, StyleParamValue, STYLE_PARAM_STRING_MAX
} from 'aarc-core/models/cvs/recordCanvas/params';

/**
 * 单参数控件（docs/diy-style-params + docs/diy-custom-tool）：五型控件的统一分发，
 * 从 StyleParamsForm 抽取——样式参数表单（param 行）与自定义工具 UI（param 行、
 * 结构化列表元素字段）共用同一套控件，避免两套行为漂移。
 *
 * 受控组件：modelValue 为当前显示值，用户输入经输入级约束后 emit update。
 * number 越界钳制/string 长度上限由声明给出；清空中等中间态不写（blur 后回落生效值）。
 * 经 defineExpose 暴露 closePanel()：宿主在"点击面板外关闭全部取色器"场景里调用。
 */

const props = defineProps<{
    decl: StyleParamDecl
    modelValue: StyleParamValue
}>()
const emit = defineEmits<{
    (e: 'update', value: StyleParamValue): void
}>()

function setNum(evt: Event){
    const v = (evt.target as HTMLInputElement).valueAsNumber
    if(!Number.isFinite(v))
        return  //清空中等中间态不写；blur 后控件显示回落生效值
    const d = props.decl as StyleParamDecl & { type: 'number' }
    const min = d.min ?? -Infinity, max = d.max ?? Infinity
    emit('update', clamp(v, min, max))
}
function setBool(evt: Event){
    emit('update', (evt.target as HTMLInputElement).checked)
}
function setStr(evt: Event){
    emit('update', (evt.target as HTMLInputElement).value)
}
const hasRange = props.decl.type === 'number' && props.decl.min !== undefined && props.decl.max !== undefined
/** 数字滑块的 step：声明给了用声明，否则按区间宽度取一个顺眼的粒度 */
function numStep(d: StyleParamDecl): number {
    if(d.type !== 'number')
        return 1
    if(d.step !== undefined)
        return d.step
    if(d.min !== undefined && d.max !== undefined){
        const span = d.max - d.min
        const rough = span / 100
        const mag = Math.pow(10, Math.floor(Math.log10(rough)))
        return rough / mag >= 5 ? mag : mag / 10
    }
    return 1
}
const stringMax = props.decl.type === 'string' ? (props.decl.maxLength ?? STYLE_PARAM_STRING_MAX) : STYLE_PARAM_STRING_MAX

const colorPicker = ref<{ closePanel(): void } | null>(null)
function closePanel(){
    colorPicker.value?.closePanel()
}
defineExpose({ closePanel })
</script>

<template>
<div class="styleParamControl">
    <template v-if="decl.type === 'number'">
        <div class="viewableRange">
            <input v-if="hasRange" type="range"
                :value="modelValue as number" :min="decl.min" :max="decl.max" :step="numStep(decl)"
                @input="setNum($event)"/>
            <input type="number" :value="modelValue as number"
                :min="decl.min" :max="decl.max" :step="decl.type === 'number' ? decl.step : undefined"
                @change="setNum($event)"/>
        </div>
    </template>
    <template v-else-if="decl.type === 'boolean'">
        <input type="checkbox" :checked="modelValue as boolean" @change="setBool($event)"/>
    </template>
    <template v-else-if="decl.type === 'color'">
        <AuColorPicker ref="colorPicker"
            :model-value="modelValue as string" :pos="-120"
            @update:model-value="emit('update', $event)"
            :panel-click-stop-propagation="true" :entry-respond-delay="1">
        </AuColorPicker>
    </template>
    <template v-else-if="decl.type === 'enum'">
        <select :value="modelValue as string" @change="setStr($event)">
            <option v-for="o in decl.options" :key="o.value" :value="o.value">{{ o.label ?? o.value }}</option>
        </select>
    </template>
    <template v-else>
        <input type="text" :value="modelValue as string" :maxlength="stringMax"
            spellcheck="false" @change="setStr($event)"/>
    </template>
</div>
</template>

<style scoped lang="scss">
.styleParamControl{
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    .viewableRange{
        flex-grow: 1;
        display: flex;
        align-items: center;
        gap: 4px;
    }
    input[type="text"]{
        width: 100%;
    }
}
</style>
