// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore, storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { ControlPoint, SelectionGroup, TextTag } from "../save";
import { Coord } from "../coord";
import { useSaveStore } from "./saveStore";
import { coordDistSqLessThan } from "aarc-core/utils/coordUtils/coordDist";
import { quadCoordDistSqLessThan } from "aarc-core/utils/coordUtils/coordRect";
import { useTextTagRectStore } from "./saveDerived/textTagRectStore";
import { coordAdd, coordSub } from "aarc-core/utils/coordUtils/coordMath";
import { isFocusingInput } from "aarc-core/utils/domUtils/focusingInput";
import { useCvsFrameStore } from "./cvsFrameStore";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { useOnDetectStore } from "./saveDerived/saveDerivedDerived/onDetectStore";
import { collabLockKeyOf, useCollabLockStore } from "./collabLockStore";

type SelectionTarget = ControlPoint|TextTag
export const useSelectionStore = defineStore('selection', ()=>{
    const selected = ref<Set<SelectionTarget>>(new Set())
    const mode = ref<'add'|'sub'|'idle'>('idle')
    const brushStatus = ref<'up'|'down'>('up')
    const enabled = computed(() => mode.value != 'idle')
    const working = computed(() => mode.value != 'idle' && brushStatus.value == 'down')
    const showControl = ref(false)
    const showedControl = ref(false)
    const selCursor = ref<Coord>()
    const saveStore = useSaveStore()
    const onDetectStore = useOnDetectStore()
    const editorLocalConfig = useEditorLocalConfigStore()
    const { save } = storeToRefs(saveStore)
    const { enumerateTextTagRects } = useTextTagRectStore()
    const collabLockStore = useCollabLockStore()

    //协作锁：被他人锁定的对象不进选区（否则 draggingCommit 会连带移动它们）；
    //进入选区的对象乐观加锁，离开选区（含清空）时释放
    function trySelectWithLock(t: SelectionTarget){
        const key = collabLockKeyOf(t)
        if(collabLockStore.isLockedByOther(key))
            return
        selected.value.add(t)
        collabLockStore.acquireMine(key, t)
    }
    function deselectWithLock(t: SelectionTarget){
        selected.value.delete(t)
        collabLockStore.releaseMine(collabLockKeyOf(t))
    }

    //本地删除（移除按钮、删除区、点合并、删线级联等）后，被选中的对象引用会成为"幽灵"：
    //仍占着协作锁、仍计入选区、其死 id 可能被写入新建选区组。借删除钩子统一清出选区并释放锁。
    function pruneDeleted(id:number, isPt:boolean){
        for(const s of [...selected.value]){
            if(('dir' in s) === isPt && s.id === id)
                deselectWithLock(s)
        }
    }
    saveStore.onDeletedPoint(id=>pruneDeleted(id, true))
    saveStore.onDeletedTextTag(id=>pruneDeleted(id, false))
    
    function getBrushRadius(){
        return useCvsFrameStore().getViewRectBiggerSideLength() / 10 * useEditorLocalConfigStore().selectionSize
    }
    function brush(coord?:Coord){
        selCursor.value = coord
        if(!coord || !working.value) return
        let radius = getBrushRadius()
        const radiusSq = radius ** 2
        for(const p of save.value?.points ?? []){
            if(coordDistSqLessThan(coord, p.pos, radiusSq)){
                if(mode.value == 'add'){
                    //配置为“不添加到选区”时，跳过锁定线路上的点；减选不过滤，便于把已锁定的存量选中项刷出
                    if(editorLocalConfig.selectionLockedBehavior == 'exclude'
                        && onDetectStore.ptLockedByLines(p.id))
                        continue
                    trySelectWithLock(p)
                }
                else if(mode.value == 'sub')
                    deselectWithLock(p)
            }
        }
        enumerateTextTagRects((id, item)=>{
            if(quadCoordDistSqLessThan(item.quad, coord, radiusSq)){
                const t = saveStore.getTextTagById(id)
                if(!t) return
                if(mode.value == 'add')
                    trySelectWithLock(t)
                else if(mode.value == 'sub')
                    deselectWithLock(t)
            }
        })
    }
    function setBrushStatus(status:'up'|'down'){
        brushStatus.value = status
    }

    //把选区组里的id解析回对象引用灌入selected（多组取并集），已删除元素的死id直接跳过
    function applyGroups(groups:SelectionGroup[]){
        for(const g of groups){
            for(const id of g.ptIds){
                const pt = saveStore.getPtById(id)
                if(pt)
                    trySelectWithLock(pt)
            }
            for(const id of g.tagIds){
                const tag = saveStore.getTextTagById(id)
                if(tag)
                    trySelectWithLock(tag)
            }
        }
    }

    //当前多选的 id 集合（按点/文本标签分开）
    function selectedIdSets(){
        const ptIds = new Set<number>()
        const tagIds = new Set<number>()
        for(const s of selected.value){
            if('dir' in s)
                ptIds.add(s.id)
            else
                tagIds.add(s.id)
        }
        return { ptIds, tagIds }
    }

    //"仅留此项"缩选前的完整选区快照（id 形式），供"恢复整组"还原；不触碰选区组数据
    const narrowedFrom = ref<{ptIds:number[], tagIds:number[]}>()
    //把选区缩小到只剩指定元素（须已在选区内），便于在保持编组的前提下单独移动它
    function narrowToOnly(t: SelectionTarget){
        if(!selected.value.has(t) || selected.value.size < 2)
            return
        const { ptIds, tagIds } = selectedIdSets()
        narrowedFrom.value = { ptIds: [...ptIds], tagIds: [...tagIds] }
        for(const s of [...selected.value]){
            if(s !== t)
                deselectWithLock(s)
        }
    }
    //还原缩选前的完整选区；期间被删除的元素（死 id）自动跳过
    function restoreNarrowed(){
        const snap = narrowedFrom.value
        if(!snap)
            return
        narrowedFrom.value = undefined
        for(const id of snap.ptIds){
            const p = saveStore.getPtById(id)
            if(p)
                trySelectWithLock(p)
        }
        for(const id of snap.tagIds){
            const t = saveStore.getTextTagById(id)
            if(t)
                trySelectWithLock(t)
        }
    }
    //当前多选的 id 集合与某个选区组完全一致时，返回该组
    //比较前先剔除组内的死 id 并去重，避免脏数据（如历史遗留）导致匹配永远失败、解组按钮不出现
    const matchedSelectionGroup = computed<SelectionGroup|undefined>(()=>{
        if(selected.value.size === 0)
            return undefined
        const { ptIds, tagIds } = selectedIdSets()
        return save.value?.selectionGroups?.find(g=>{
            const gPtIds = new Set(g.ptIds.filter(id=>!!saveStore.getPtById(id)))
            const gTagIds = new Set(g.tagIds.filter(id=>!!saveStore.getTextTagById(id)))
            return gPtIds.size === ptIds.size && gTagIds.size === tagIds.size
                && [...gPtIds].every(id=>ptIds.has(id))
                && [...gTagIds].every(id=>tagIds.has(id))
        })
    })

    function enableForTouchScreen(setMode?:'add'|'sub'){
        mode.value = setMode ?? 'add'
        showControl.value = true
        showedControl.value = true
    }
    function disableForTouchScreen(){
        mode.value = 'idle'
        showControl.value = false
        selCursor.value = undefined
    }

    const draggingOriginal = ref<Coord>()
    const draggingDelta = ref<Coord>()
    const dragged = ref(false)
    function draggingStart(tar:SelectionTarget, c:Coord){
        if(!selected.value.has(tar)) return
        draggingOriginal.value = c
        draggingDelta.value = undefined
    }
    function draggingDrag(tar:SelectionTarget, c:Coord){
        if(!selected.value.has(tar)) return
        if(!draggingOriginal.value) return
        draggingDelta.value = coordSub(c, draggingOriginal.value)
    }
    function draggingCommit(draggedItem:SelectionTarget){
        if(!selected.value.has(draggedItem)) return
        if(selected.value.size == 0 || !draggingDelta.value){
            draggingDelta.value = undefined
            return
        }
        selected.value.forEach(s=>{
            if(draggedItem === s) return
            s.pos = coordAdd(s.pos, draggingDelta.value ?? [0, 0])
        })
        draggingOriginal.value = undefined
        draggingDelta.value = undefined
        dragged.value = true
    }
    // draggingCommit 的逆操作：拖动收尾时放弃提交（如落在删除区、删除行为弹窗挂起/取消），
    // 其余选中元素保持原位；被拖元素本身的位置不动。入参可省略（元素已删除/选区已清空时）
    function draggingRollback(draggedItem?: SelectionTarget){
        if(draggedItem && selected.value.has(draggedItem) && draggingDelta.value){
            selected.value.forEach(s=>{
                if(draggedItem === s) return
                s.pos = coordSub(s.pos, draggingDelta.value ?? [0, 0])
            })
        }
        draggingOriginal.value = undefined
        draggingDelta.value = undefined
    }

    // pinia单例，该语句仅执行一次
    document.addEventListener('keydown', e => {
        setMode(e)
        clearIfEsc(e)
    });
    document.addEventListener('keyup', e => {
        setMode(e)
    });
    function setMode(e: KeyboardEvent){
        if(isFocusingInput())
            return
        if(e.shiftKey) {
            if (e.ctrlKey || e.metaKey) 
                mode.value = 'sub'
            else 
                mode.value = 'add'
        } else {
            mode.value = 'idle'
        }
    }
    function clearIfEsc(e: KeyboardEvent){
        if(e.key == 'Escape'){
            clear()
        }
    }
    function clear(){
        disableForTouchScreen()
        narrowedFrom.value = undefined
        selected.value.forEach(s=>collabLockStore.releaseMine(collabLockKeyOf(s)))
        selected.value.clear()
    }

    return {
        selected,
        mode,
        working,
        enabled,
        showControl,
        showedControl,
        selCursor,
        getBrushRadius,
        brush,
        brushStatus,
        setBrushStatus,
        applyGroups,
        selectedIdSets,
        narrowedFrom,
        narrowToOnly,
        restoreNarrowed,
        matchedSelectionGroup,
        clear,
        enableForTouchScreen,
        disableForTouchScreen,
        draggingDelta,
        draggingStart,
        draggingDrag,
        draggingCommit,
        draggingRollback,
        dragged
    }
})