// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { UserFileDto } from "aarc-core/models/types/apiShapes";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

/**
 * 打开收藏夹时的一次性取用意图（由消费方在 openFavoritesSidebar 时传入）
 */
export interface FavoritesPickIntent {
    /**
     * 本次取用的回调（优先于全局 onFavoriteFileSelected），被消费一次后失效；
     * contentUrl 为宿主拼好的按 uniqueName 的绝对固定链接，存量资源无 uniqueName 时为 undefined
     */
    onSelected?: (userFile: UserFileDto, contentUrl: string | undefined) => void
    /** 按资源类型过滤收藏列表（如 'icon' / 'lineStyle'）；具体枚举由宿主映射 */
    fileType?: string
    /** 取用一次后立即关闭侧栏；缺省 false（允许连续取用多个） */
    closeOnSelect?: boolean
}

export const useUserFileFavoriteStore = defineStore('userFileFavorite', ()=>{
    const openFavoritesSidebarImpl = ref<()=>void>()
    /** 宿主是否已注入“打开收藏夹侧栏”实现；未注入时 core 隐藏相关入口 */
    const hasOpenFavoritesSidebar = computed(()=>!!openFavoritesSidebarImpl.value)
    let openFavoritesSidebarWarned = false
    /** 由宿主注入“打开收藏夹侧栏”的实现（web 在 UserFileFavorites.vue 注册） */
    function initOpenFavoritesSidebar(cb: ()=>void){
        openFavoritesSidebarImpl.value = cb
        openFavoritesSidebarWarned = false
    }
    /** 本次取用的一次性回调（宿主选中文件时优先消费） */
    const pendingOnSelected = ref<(userFile: UserFileDto, contentUrl: string | undefined) => void>()
    /** 本次打开的列表过滤类型（宿主映射为后端枚举；下次打开时重置） */
    const pickFileType = ref<string>()
    /** 本次打开是否"取用后立即关闭侧栏"（宿主消费；下次打开时重置） */
    const pickCloseOnSelect = ref(false)
    function openFavoritesSidebar(intent?: FavoritesPickIntent){
        pendingOnSelected.value = intent?.onSelected
        pickFileType.value = intent?.fileType
        pickCloseOnSelect.value = intent?.closeOnSelect ?? false
        if(openFavoritesSidebarImpl.value){
            openFavoritesSidebarImpl.value()
        }else if(!openFavoritesSidebarWarned){
            console.warn('openFavoritesSidebar 未注入，宿主需调用 initOpenFavoritesSidebar 注册')
            openFavoritesSidebarWarned = true
        }
    }
    const onFavoriteFileSelected = ref<(userFile: UserFileDto, contentUrl: string | undefined) => void>(()=>{})
    /**
     * 宿主在用户选中收藏文件时调用；
     * contentUrl 为宿主拼好的按 uniqueName 的绝对固定链接（无 uniqueName 时传 undefined）；
     * 返回 true 表示被本次意图的 onSelected 消费，否则走全局 onFavoriteFileSelected
     */
    function notifyFileSelected(userFile: UserFileDto, contentUrl: string | undefined): boolean{
        const cb = pendingOnSelected.value
        pendingOnSelected.value = undefined
        if(cb){
            cb(userFile, contentUrl)
            return true
        }
        onFavoriteFileSelected.value(userFile, contentUrl)
        return false
    }
    return {
        initOpenFavoritesSidebar,
        hasOpenFavoritesSidebar,
        openFavoritesSidebar,
        pickFileType,
        pickCloseOnSelect,
        onFavoriteFileSelected,
        notifyFileSelected
    }
})
