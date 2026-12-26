// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore, storeToRefs } from "pinia";
import { computed, nextTick, ref } from "vue";
import { useEnvStore } from "./envStore";
import { ControlPoint } from "../save";
import { coordDist } from "aarc-core/utils/coordUtils/coordDist";
import { numberCmpEpsilon } from "aarc-core/utils/consts";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { useSaveStore } from "./saveStore";

export const searchMarkForEmptyName = '---'

export const useNameSearchStore = defineStore('nameSearch', ()=>{
    const showPrivate = ref(false)
    const show = computed(()=>showPrivate.value)
    const searchText = ref<string>()
    const searchInput = ref<HTMLInputElement>()
    const saveStore = useSaveStore()
    const showResults = computed(()=>{
        return show.value && !!searchText.value?.trim()
    })

    function init(searchInputElement:HTMLInputElement){
        searchInput.value = searchInputElement
    }
    function toggleShow(force?:boolean|string){
        if(force === undefined){
            force = !showPrivate.value
        }
        if(force){
            if(typeof force === 'string'){
                nextTick(()=>{
                    searchText.value = force
                })
            }
        }
        else{
            searchText.value = ''
        }
        const newValueOfShow = !!force
        if(newValueOfShow){
            searchInput.value?.focus()
            const envStore = useEnvStore()
            envStore.endEveryEditing({rerenderIfEdited:true})
            envStore.cancelActive()
        }
        showPrivate.value = newValueOfShow
    }

    const { duplicateNameDistThrs } = storeToRefs(useEditorLocalConfigStore())
    function ptFarEnough(p0: ControlPoint, p1: ControlPoint){
        let dist = coordDist(p0.pos, p1.pos)
        let thrs = Number(duplicateNameDistThrs.value) ?? 0
        let farEnough = dist > (thrs + numberCmpEpsilon)
        return farEnough
    }
    function findDuplicateAndFarEnoughCore(getName: (pt: ControlPoint) => string | undefined){
        const seen = new Set<string>();
        const dup = new Set<string>()
        for (const pt of saveStore.save?.points ?? []) {
            let n = getName(pt)?.trim()
            // 只属于伪线(isFake)的点不参与重名判断（与 NameEdit、NameSearch 口径一致）
            if(n && !saveStore.isPtOnlyOnFakeLines(pt.id)){
                if (seen.has(n))
                    dup.add(n)
                else
                    seen.add(n);
            }
        }
        let found:string|undefined = undefined
        dup.forEach(dupName=>{
            if(found) return
            const pts = saveStore.save?.points.filter(x =>
                getName(x) && dupName == getName(x)?.trim() && !saveStore.isPtOnlyOnFakeLines(x.id))
            if(pts && pts.length > 1){
                if(ptFarEnough(pts[0], pts[1])){
                    found = dupName
                }
            }
        })
        return found;
    }
    /** 重名检测（主站名 name） */
    function findDuplicateAndFarEnough(){
        return findDuplicateAndFarEnoughCore(pt => pt.name)
    }
    /** 重名检测（副站名 nameS）：口径与主站名一致（trim、伪线点排除、间距阈值） */
    function findDuplicateNameSAndFarEnough(){
        return findDuplicateAndFarEnoughCore(pt => pt.nameS)
    }

    return {
        show, searchText, searchInput, showResults, toggleShow, init,
        ptFarEnough, findDuplicateAndFarEnough, findDuplicateNameSAndFarEnough
    }
})