// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";

/**
 * “删除行为”询问弹窗的状态（批量选择设置处于“未选择”时，删除选区内元素触发）：
 * envStore 挂起“仅删一个/全部删除”两个执行体，SelectionDeletePrompt 组件展示询问、
 * 确认时回写 editorLocalConfig.selectionDeleteBehavior 并执行所选。
 * 执行体保存在闭包而非 state（state 会被持久化插件序列化）。
 */
export const useSelectionDeletePromptStore = defineStore('selectionDeletePrompt', ()=>{
    const promptShow = ref(false)
    let deleteOne: (() => void) | undefined
    let deleteAll: (() => void) | undefined

    function ask(one: () => void, all: () => void){
        deleteOne = one
        deleteAll = all
        promptShow.value = true
    }
    function take(choice: 'all' | 'single'){
        const fn = choice === 'all' ? deleteAll : deleteOne
        deleteOne = undefined
        deleteAll = undefined
        promptShow.value = false
        return fn
    }
    function cancel(){
        deleteOne = undefined
        deleteAll = undefined
        promptShow.value = false
    }
    return { promptShow, ask, take, cancel }
})
