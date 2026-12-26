// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save } from "aarc-core/models/save";
import { AurPatchStore } from "@aurouscia/au-undo-redo";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useSaveStore } from "../saveStore";
import { useSelectionStore } from "../selectionStore";
import { useResetterStore } from "./resetterStore";
import { SavePatch } from "../saveDerived/staClusterStore.pure";

export const useUndoStore = defineStore('undo', ()=>{
    const saveStore = useSaveStore()
    const selectionStore = useSelectionStore()
    const resetterStore = useResetterStore()
    
    let urPatches: AurPatchStore<Save>|null = null
    const canUndo = ref(false)
    const canRedo = ref(false)

    function initUndo(initialState: Save){
        urPatches = new AurPatchStore(initialState, 50, (canU, canR) => {
            console.log({canU, canR})
            canUndo.value = canU
            canRedo.value = canR
        })
    }

    function push(state: Save){
        if(!urPatches){
            initUndo(state)
            return
        }
        urPatches.push(state)
    }

    // 协作场景：远程变更应用到 save 后调用，
    // 让后续 push 以新状态为基线计算 diff，远程变更不会进入本地 undo 栈
    function syncBaseline(state: Save){
        if(!urPatches){
            initUndo(state)
            return
        }
        urPatches.syncBaseline(state)
    }

    async function undo(){
        if(!urPatches || !canUndo.value)
            return
        // undo 应用的是当前 pointer 处的 patch（应用后 pointer 才后移）
        const patch = urPatches.history[urPatches.pointer] as unknown as SavePatch | undefined
        const state = urPatches.undo()
        if(state){
            await restoreState(state, patch)
        }
    }

    async function redo(){
        if(!urPatches || !canRedo.value)
            return
        const state = urPatches.redo()
        if(state){
            // redo 先前移 pointer 再应用该处的 patch
            const patch = urPatches.history[urPatches.pointer] as unknown as SavePatch | undefined
            await restoreState(state, patch)
        }
    }

    async function restoreState(state: Save, patch?: SavePatch){
        // TODO: activeCvsDispatcher会因为获取不到画布报错一次，有点难看不过问题不大
        saveStore.save = state
        // save被整体替换，selected中的引用全部失效，必须清空
        selectionStore.selected.clear()
        resetterStore.resetDerivedStores(patch)
        await resetterStore.relaunchDerivedStores()
    }

    function clear(){
        urPatches = null
        canUndo.value = false
        canRedo.value = false
    }

    return {
        canUndo: computed(()=>canUndo.value),
        canRedo: computed(()=>canRedo.value),
        push,
        syncBaseline,
        undo,
        redo,
        clear
    }
})
