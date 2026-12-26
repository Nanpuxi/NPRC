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
import { storeToRefs } from 'pinia';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig';
import { useSelectionDeletePromptStore } from 'aarc-core/models/stores/selectionDeletePromptStore';

const promptStore = useSelectionDeletePromptStore()
const { promptShow } = storeToRefs(promptStore)
const editorLocalConfigStore = useEditorLocalConfigStore()

//删除行为未选择（undefined）时，删除选区内元素由 envStore 挂起并弹窗引导设置
const choice = ref<'all' | 'single'>('single')
function confirm(){
    editorLocalConfigStore.selectionDeleteBehavior = choice.value
    promptStore.take(choice.value)?.()
}
</script>

<template>
    <Prompt v-if="promptShow" :bg-click-close="true" @close="promptStore.cancel">
        <div class="selectionDeleteInit">
            <div class="title">删除行为</div>
            <div class="smallNote">要删除的元素处于多选选区内<br/>如何处理选区内的其他元素？</div>
            <label>
                <input type="radio" value="all" v-model="choice"/>
                全部删除（整个选区一并删除）
            </label>
            <label>
                <input type="radio" value="single" v-model="choice"/>
                仅删一个（保留选区其余元素）
            </label>
            <button @click="confirm">确认</button>
            <div class="smallNote">现在可直接点击确认<br/>可稍后在“工具-批量选择功能设置”中调整</div>
        </div>
    </Prompt>
</template>

<style scoped lang="scss">
.selectionDeleteInit{
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 240px;
    .title{
        font-weight: bold;
        text-align: center;
    }
    label{
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 14px;
    }
    button{
        align-self: center;
        padding-left: 20px;
        padding-right: 20px;
    }
    .smallNote{
        font-size: 12px;
        color: gray;
        text-align: center;
    }
}
</style>
