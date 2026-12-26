// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { homePageName } from "@/pages/homes/routes/routesNames";
import { defineStore } from "pinia";
import { ref } from "vue";
import { useRouter } from "vue-router";

const storeId = 'enteredCanvasFrom'
const commentPromptExpireMs = 60 * 1000

export const useEnteredCanvasFromStore = defineStore(storeId,()=>{
    const router = useRouter()
    const route = ref<string>()
    /** 记录每个存档Id的"已查看Comment弹窗"时间戳，过期60秒 */
    const commentPromptChecked = ref<Record<number, number>>({})

    function setEnteredFrom(){
        route.value = router.currentRoute.value.fullPath
    }

    function goBackToWhereWeEntered(){
        if(route.value){
            router.push(route.value)
        }
        else{
            router.push({name: homePageName})
        }
    }

    function markCommentPromptChecked(saveId: number){
        commentPromptChecked.value[saveId] = Date.now()
    }

    function isCommentPromptChecked(saveId: number): boolean{
        const now = Date.now()
        const record = commentPromptChecked.value
        // 先移除所有过期项目
        for(const id in record){
            if(now - record[id] > commentPromptExpireMs){
                delete record[id]
            }
        }
        // 再判断当前存档是否在里面
        return !!record[saveId]
    }

    return {
        route,
        commentPromptChecked,
        setEnteredFrom,
        goBackToWhereWeEntered,
        markCommentPromptChecked,
        isCommentPromptChecked
    }
}, {
    persist:{
        key:`aarc-${storeId}`,
        pick: ['route', 'commentPromptChecked']
    }
})
