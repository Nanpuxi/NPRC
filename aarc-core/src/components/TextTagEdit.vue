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
import { useTextTagEditStore } from 'aarc-core/models/stores/textTagEditStore';
import { storeToRefs } from 'pinia';
import { useTwinTextarea } from './composables/useTwinTextarea';
import TextTagOptions from './sidebars/options/TextTagOptions.vue';
import { computed, onMounted, onUnmounted, useTemplateRef } from 'vue';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import foldImg from 'aarc-core/assets/ui/fold.svg'
import settingsImg from 'aarc-core/assets/ui/settings.svg'
import pinyinConvertImg from 'aarc-core/assets/ui/pinyinConvert.svg'
import { disableContextMenu, enableContextMenu } from 'aarc-core/utils/eventUtils/contextMenu';
import { usePinyinConvert } from './composables/usePinyinConvert';

const textTagEditStore = useTextTagEditStore()
const envStore = useEnvStore()
const { 
    textMain, textSub, editing, edited, targetForType
} = storeToRefs(textTagEditStore)
const inputPlaceholder = computed<string|undefined>(()=>{
    const t = targetForType.value
    if(t==='common')
        return "留空使用线路名"
    if(t==='terrain')
        return "留空使用地形名"
    return "请输入文本"
})

const { convertPinyin, pinyinOverriding, pinyinBlocked } = usePinyinConvert(textMain, textSub, ()=>textTagEditStore.applyText(),
    ()=>textTagEditStore.target?.pinyinConvertPreset)
async function convertPinyinCall(){
    await convertPinyin()
}

const mainInput = useTemplateRef('mainInput')
const subInput = useTemplateRef('subInput')
const textEditorDiv = useTemplateRef('textEditorDiv')
const textTagOptionsPanel = useTemplateRef('textTagOptionsPanel')
const { 
    mainRows,
    subRows,
    keyHandler,
    inputHandler
} = useTwinTextarea({
    isEditing: editing,
    main: textMain,
    sub: textSub,
    mainMaxRow: 10,
    subMaxRow: 10,
    apply: textTagEditStore.applyText,
    endEditing: textTagEditStore.endEditing,
    pinyinConvert: convertPinyin,
    pinyinBlocked,
    mainInput,
    subInput,
})
function focusHandler(){
    enableContextMenu(10)
}
function blurHandler(){
    disableContextMenu()
}

onMounted(()=>{
    window.addEventListener('keydown', keyHandler)
    if(!textEditorDiv.value)
        throw new Error('textEditorDiv 获取失败')
    textTagEditStore.init(textEditorDiv.value, (t)=>{
        textTagOptionsPanel.value?.startEditing(t)
    })
})
onUnmounted(()=>{
    console.log('unmounted')
    window.removeEventListener('keydown', keyHandler)
})
</script>

<template>
    <div class="textTagEditor bangPanel" :class="{retracted:!editing}" ref="textEditorDiv">
        <div>
            <textarea v-model="textMain" ref="mainInput" :rows="mainRows" @input="inputHandler('main')" :placeholder="inputPlaceholder"
                @focus="focusHandler()" @blur="blurHandler()" spellcheck="false"></textarea>
            <textarea v-model="textSub" ref="subInput" :rows="subRows" @input="inputHandler('sub')" :placeholder="inputPlaceholder"
                @focus="focusHandler()" @blur="blurHandler()" class="secondary" spellcheck="false"></textarea>
        </div>
        <div @click="envStore.duplicateTextTag();textTagEditStore.endEditing()" class="duplicateBtn sqrBtn withShadow">
            <div class="dupA"></div><div class="dupB"></div>
        </div>
        <div @click="convertPinyinCall" class="pinyinConvertBtn sqrBtn withShadow" :class="{pinyinOverriding, pinyinBlocked}">
            <img v-if="!pinyinOverriding" :src="pinyinConvertImg"/>
            <div v-else>再次<br/>点击</div>
        </div>
        <div @click="textTagEditStore.textTagOptionsPanelOpen" class="settingsBtn sqrBtn withShadow">
            <img :src="settingsImg"/>
        </div>
        <div @click="textTagEditStore.endEditing()" class="retractBtn sqrBtn withShadow">
            <img :src="foldImg"/>
        </div>
    </div>
    <TextTagOptions ref="textTagOptionsPanel" @changed="edited=true"></TextTagOptions>
</template>

<style scoped lang="scss">
</style>