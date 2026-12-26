// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore, storeToRefs } from "pinia";
import { ref } from "vue";
import { Coord } from "../coord";
import { useCvsFrameStore } from "./cvsFrameStore";
import { discardAreaSideRatio } from "aarc-core/utils/consts";

export const useDiscardAreaStore = defineStore('discardArea', ()=>{
    const discarding = ref<'no'|'hint'|'active'>('no')
    const cvsFrameStore = useCvsFrameStore()
    const { cvsFrame } = storeToRefs(cvsFrameStore)
    function getDiscardAreaSideLength(){
        const w = cvsFrame.value?.clientWidth||0
        const h = cvsFrame.value?.clientHeight||0
        return (w + h)/2 * discardAreaSideRatio
    }
    function getDiscardAreaInfo():{poly:Coord[], origin:Coord, size:number}{
        const sideLength = getDiscardAreaSideLength()
        const originClient:Coord = [0, 0]
        const rightClient:Coord = [sideLength, 0]
        const lowClient:Coord = [0, sideLength]
        const origin = cvsFrameStore.translateFromClient(originClient) || [0,0]
        const right = cvsFrameStore.translateFromClient(rightClient) || [0,0]
        const low = cvsFrameStore.translateFromClient(lowClient) || [0,0]
        const size = right[0]-origin[0]
        const poly = [origin, low, right]
        return {
            poly,
            origin,
            size
        }
    }
    function discardStatus(clientCoord:Coord){
        const sideLength = getDiscardAreaSideLength()
        const xySum = clientCoord[0] + clientCoord[1]
        const inArea = xySum < sideLength
        discarding.value = inArea ? 'active' : 'hint'
        return inArea
    }
    function resetDiscarding(){
        discarding.value = 'no'
    }
    return {
        discardStatus,
        discarding,
        getDiscardAreaInfo,
        resetDiscarding,
        clearItems:resetDiscarding
    }
})