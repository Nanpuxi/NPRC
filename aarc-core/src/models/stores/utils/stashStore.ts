// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save } from "aarc-core/models/save";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useSaveStore } from "../saveStore";
import rfdc from "rfdc";
import { useResetterStore } from "./resetterStore";
import { useUniqueComponentsStore } from "aarc-core/app/globalStores/uniqueComponents";

const clone = rfdc()
export const useStashStore = defineStore('stash', ()=>{
    const { showPop } = useUniqueComponentsStore()
    const saveStore = useSaveStore()
    const resetterStore = useResetterStore()
    const s = ref<Save>()
    const lineCount = ref(0)
    const staCount = ref(0)
    const time = ref(0)
    
    function freeze(){
        if(s.value){
            const mins = getTimeSpanMins()
            if(!window.confirm(`暂存只有一份，确定要覆盖当前暂存（${mins}分钟前）的状态？`)){
                return
            }
        }
        s.value = clone(saveStore.save)
        lineCount.value = saveStore.getLineCount()
        staCount.value = saveStore.getStaCount()
        time.value = Date.now()
        showPop('已暂存', 'success')
    }
    async function thaw(){
        if(s.value){
            const mins = getTimeSpanMins()
            if(window.confirm(`确定要丢弃当前改动，还原为暂存时（${mins}分钟前）的状态？`)){
                saveStore.save = clone(s.value)
                resetterStore.resetDerivedStores()
                await resetterStore.relaunchDerivedStores()
                showPop('已还原', 'success')
            }
        }
    }
    const thawable = computed(()=>!!s.value)
    function getTimeSpanMins(){
        let mins = Math.ceil((Date.now() - time.value)/1000/60)
        return mins
    }

    return {
        freeze,
        thaw,
        thawable
    }
})