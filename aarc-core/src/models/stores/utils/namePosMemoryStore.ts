// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPoint } from "aarc-core/models/save";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

export interface NamePosMemory {
    nameP?: ControlPoint['nameP'],
    anchorX?: ControlPoint['anchorX'],
    anchorY?: ControlPoint['anchorY'],
    noLeader?: ControlPoint['noLeader'],
    nameAngle?: ControlPoint['nameAngle'],
}

export const useNamePosMemoryStore = defineStore('namePosMemory', ()=>{
    const mem = ref<NamePosMemory>()
    const hasMem = computed(()=>!!mem.value)

    function write(pt: ControlPoint){
        mem.value = {
            nameP: pt.nameP ? [...pt.nameP] : undefined,
            anchorX: pt.anchorX,
            anchorY: pt.anchorY,
            noLeader: pt.noLeader,
            nameAngle: pt.nameAngle,
        }
    }
    function clear(){
        mem.value = undefined
    }
    function clearItems(){
        clear()
    }
    /**
     * 将记忆值应用到指定点：覆盖其站名位置相关属性
     * （nameP、anchorX、anchorY、noLeader、nameAngle）。
     * @param pt 目标点，会被就地修改
     * @returns 是否成功应用；无记忆时返回 false 且不修改目标点
     */
    function apply(pt: ControlPoint): boolean{
        if(!mem.value)
            return false
        if(mem.value.nameP)
            pt.nameP = [...mem.value.nameP]
        pt.anchorX = mem.value.anchorX
        pt.anchorY = mem.value.anchorY
        pt.noLeader = mem.value.noLeader
        pt.nameAngle = mem.value.nameAngle
        return true
    }

    return {
        hasMem,
        write,
        clear,
        clearItems,
        apply
    }
})
