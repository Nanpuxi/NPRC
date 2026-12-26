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
import { convertLineSeppedToCommaSepped } from 'aarc-core/utils/lang/fontStr';
import { computed } from 'vue';

const fonts = defineModel<string | undefined>()
const fontWeight = defineModel<string>('fontWeight')
const fontStyle = defineModel<string>('fontStyle')
const props = defineProps<{allowUndefined?:boolean}>()

const commaSepValue = computed(()=>{
    return convertLineSeppedToCommaSepped(fonts.value)
})

type Option = {value:string|undefined, label:string}
const fontWeightOptions:Option[] = [
    { value: 'lighter', label: '细' },
    { value: '', label: '标准' },
    { value: 'bold', label: '粗' },
    { value: 'bolder', label: '更粗' },
    { value: '100', label: '100' },
    { value: '200', label: '200' },
    { value: '300', label: '300' },
    { value: '400', label: '400' },
    { value: '500', label: '500' },
    { value: '600', label: '600' },
    { value: '700', label: '700' },
    { value: '800', label: '800' },
    { value: '900', label: '900' },
]

const fontStyleOptions:Option[] = [
    { value: '', label: '标准' },
    { value: 'italic', label: '斜体' },
]

if(props.allowUndefined){
    fontWeightOptions.unshift({value:undefined, label:'默认'})
    fontStyleOptions.unshift({value:undefined, label:'默认'})
}
</script>

<template>
    <div class="font-input">
        <textarea
            v-model="fonts"
            placeholder="请输入字体名称&#10;每行一个"
            rows="3"
        ></textarea>
        <div class="selects">
            <select v-model="fontWeight">
                <option v-for="opt in fontWeightOptions" :key="opt.label" :value="opt.value">
                    {{ opt.label }}
                </option>
            </select>
            <select v-model="fontStyle">
                <option v-for="opt in fontStyleOptions" :key="opt.label" :value="opt.value">
                    {{ opt.label }}
                </option>
            </select>
        </div>
        <div v-if="commaSepValue" class="display-demo" :style="{fontFamily: commaSepValue, fontWeight: fontWeight ?? 'normal', fontStyle: fontStyle ?? 'normal'}">
            测试文本<br/>DemoText
        </div>
    </div>
</template>

<style scoped lang="scss">
.font-input {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 190px;
    margin: 0px auto;

    .selects{
        display: flex;
        align-items: center;
        gap: 6px;
        select{
            width: unset;
            flex: 1;
        }
    }

    textarea, select{
        white-space: nowrap;
        margin: 0px;
        width: 190px;
        font-size: 15px;
    }

    .display-demo{
        padding: 6px 10px;
        border-radius: 6px;
        display: inline-block;
        word-break: break-all;
        font-size: 16px;
        background: linear-gradient(135deg, #f5f7fa 0%, #e4e7f0 100%);
        border: 1px solid #d0d4dc;
        box-shadow: inset 0 1px 2px rgba(255,255,255,0.8), 0 1px 2px rgba(0,0,0,0.05);
        color: #4a5568;
        margin-top: 2px;
    }
}
</style>
