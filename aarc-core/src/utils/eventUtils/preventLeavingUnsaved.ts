// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";

/** 路由守卫注册器，由宿主注入（web 用 router.beforeEach 实现）；传入守卫函数，返回移除守卫的函数 */
export type RouteGuardRegistrar = (guard: () => boolean) => () => void

let routeGuardRegistrar: RouteGuardRegistrar | undefined

export function initRouteGuardRegistrar(r: RouteGuardRegistrar) {
    routeGuardRegistrar = r
}

const aLongTimeForUnsavedStatusMs = 3*60*1000 //三分钟
export const usePreventLeavingUnsavedStore = defineStore('preventLeavingUnsaved', ()=>{
    const preventingLeaving = ref<boolean>(false);
    const showUnsavedWarning = ref<boolean>(false);
    const unsavedForALongTime = ref<boolean>(false);
    const preventLeavingDisabled = ref<boolean>(false);
    let lastSaved:number = 0;
    function leavingHandler(){
        return "未保存"
    }
    let removeRouteGuard:(()=>void)|undefined;
    
    function preventLeaving(){
        if(preventingLeaving.value || preventLeavingDisabled.value){
            return;
        }
        console.log("限制离开")
        window.onbeforeunload = leavingHandler
        removeRouteGuard = routeGuardRegistrar?.(()=>{
            showUnsavedWarning.value = true;
            return false;
        });
        preventingLeaving.value = true;
        lastSaved = Date.now()
        unsavedForALongTime.value = false;
    }
    function releasePreventLeaving(){
        if(!preventingLeaving.value){
            return;
        }
        console.log("解除限制离开")
        window.onbeforeunload = null
        if(removeRouteGuard){
            removeRouteGuard()
            removeRouteGuard = undefined;
        }
        preventingLeaving.value = false;
        lastSaved = Date.now()
        unsavedForALongTime.value = false;
    }
    window.setInterval(()=>{
        if(!preventingLeaving.value){
            unsavedForALongTime.value = false
            return
        }else{
            const now = Date.now()
            unsavedForALongTime.value = now-lastSaved > aLongTimeForUnsavedStatusMs
        }
    }, 1000)
    return { preventLeaving, releasePreventLeaving, preventingLeaving, showUnsavedWarning, unsavedForALongTime, preventLeavingDisabled }
})