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
import { ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore';
import { useEditorLocalConfigStore, type MultiEditSyncScope, type MultiEditSyncValue } from 'aarc-core/app/localConfig/editorLocalConfig';

const selectionStore = useSelectionStore()
const editorLocalConfigStore = useEditorLocalConfigStore()
const { multiEditSyncScope } = storeToRefs(editorLocalConfigStore)

//多选同步策略未选择（undefined）时，首次多选手势结束后弹窗引导设置
const promptShow = ref(false)
const promptScope = ref<Exclude<MultiEditSyncScope, undefined>>('always')
const promptValue = ref<MultiEditSyncValue>('always')
watch(() => selectionStore.brushStatus, (status, oldStatus)=>{
    if(status === 'up' && oldStatus === 'down'
        && selectionStore.selected.size >= 2
        && multiEditSyncScope.value === undefined)
        promptShow.value = true
})
function confirm(){
    editorLocalConfigStore.multiEditSyncScope = promptScope.value
    editorLocalConfigStore.multiEditSyncValue = promptValue.value
    promptShow.value = false
}
</script>

<template>
    <Prompt v-if="promptShow">
        <div class="multiEditSyncInit">
            <div class="title">多选属性同步设置</div>
            <div class="smallNote">选中多个对象后，编辑其中一个<br/>是否要同步编辑选区的其他对象？</div>
            <label>
                同步范围
                <select v-model="promptScope">
                    <option value="never">不同步</option>
                    <option value="notGroupOnly">非选区组时同步</option>
                    <option value="groupOnly">仅选区组时同步</option>
                    <option value="always">总是同步</option>
                </select>
            </label>
            <label>
                同步方式
                <select v-model="promptValue">
                    <option value="sameValueOnly">仅值相同时同步</option>
                    <option value="always">全部同步</option>
                </select>
            </label>
            <button @click="confirm">确认</button>
            <div class="smallNote">现在可直接点击确认<br/>可稍后在“工具-批量选择功能设置”<br/>中进行更多调整</div>
        </div>
    </Prompt>
</template>

<style scoped lang="scss">
.multiEditSyncInit{
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 220px;
    .title{
        font-weight: bold;
        text-align: center;
    }
    label{
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
    }
    select{
        font-size: 16px;
    }
    button{
        align-self: center;
        padding-left: 20px;
        padding-right: 20px;
    }
    .smallNote{
        font-size: 12px;
        color: gray;
    }
}
</style>
