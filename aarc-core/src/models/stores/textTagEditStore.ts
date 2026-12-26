// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";
import { useSaveStore } from "./saveStore";
import { LineType, TextOptions, TextTag } from "../save";

export const introHead = '【入门引导】'
export const useTextTagEditStore = defineStore('textTagEdit', ()=>{
    const saveStore = useSaveStore()
    saveStore.onDeletedTextTag(disposedTextTagHandler)
    const targetId = ref<number>()
    const targetForType = ref<'common'|'terrain'|undefined>()
    const target = ref<TextTag>()
    const textMain = ref<string>()
    const textSub = ref<string>()
    const edited = ref(false)
    const editing = ref(false)
    const textInputFocusHandler = ref<()=>void>()
    const textEditorDiv = ref<HTMLDivElement>()
    const options = ref<TextOptions>()
    const openOptionsPanelCallback = ref<(textTag:TextTag)=>void>(()=>{})

    function init(textEditorDivValue:HTMLDivElement, openOptionsPanelCallbackValue:(textTag:TextTag)=>void)
    {
        textEditorDiv.value = textEditorDivValue
        openOptionsPanelCallback.value = openOptionsPanelCallbackValue
    }

    function startEditing(textTagId:number, openOptionsPanel?:boolean){
        endEditing()
        const tt = saveStore.getTextTagById(textTagId)
        if(!tt)
            return
        target.value = tt
        targetId.value = textTagId
        targetForType.value = getTargetForType()
        textMain.value = tt.text
        textSub.value = tt.textS
        if(!tt.text?.startsWith(introHead)){
            //如果是入门引导，不弹出编辑框
            editing.value = true
        }
        if(openOptionsPanel){
            textTagOptionsPanelOpen()
        }
    }
    function textTagOptionsPanelOpen(){
        if(target.value)
            openOptionsPanelCallback.value(target.value)
    }

    function applyText(){
        const tt = target.value
        if(tt){
            if(!edited.value){
                edited.value = textMain.value !== tt.text || textSub.value !== tt.textS
            }
            tt.text = textMain.value
            tt.textS = textSub.value
        }
    }
    function disposedTextTagHandler(textTagId:number){
        if(targetId.value === textTagId){
            targetId.value = -1
            textMain.value = undefined
            textSub.value = undefined
            editing.value = false;
            edited.value = false;
        }
    }

    function endEditing(){
        if(!editing.value){
            return
        }
        applyText()
        editing.value = false;
        //edited不动，因为可能结束编辑后一段时间还要读取是否edited，需要外部读取后重置状态
        target.value = undefined
        options.value = undefined
    }
    function toggleEditing(ptId:number){
        if(editing.value){
            endEditing()
        }else{
            startEditing(ptId)
        }
    }
    function getEditorDivEffectiveHeight(){
        if(!editing.value)
            return 0
        return textEditorDiv.value?.clientHeight || 0
    }
    function getTargetForType(){
        const forId = target.value?.forId
        if(!forId)
            return
        const forLine = saveStore.getLineById(forId)
        if(forLine){
            if(forLine.type === LineType.common)
                return 'common'
            if(forLine.type === LineType.terrain)
                return 'terrain'
        }
    }

    function clearItems(){
        target.value = undefined
        targetId.value = undefined
        textMain.value = undefined
        textSub.value = undefined
    }

    return {
        init, 
        targetId, target, textMain, textSub, editing, edited, targetForType, options,
        startEditing, endEditing, toggleEditing, applyText,
        textInputFocusHandler,
        textEditorDiv, getEditorDivEffectiveHeight,
        textTagOptionsPanelOpen,
        clearItems
    }
})