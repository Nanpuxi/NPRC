// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";
import { localConfigKeyPrefix } from "aarc-core/app/localConfig/common/keyPrefix";

export type UserListOrderBy = 'active'|'save'
export const defaultOrderby:UserListOrderBy = 'active'

export const useUserListLocalConfigStore = defineStore('userListLocalConfig',()=>{
    const orderby = ref<UserListOrderBy>()
    const openingSelfEdit = ref<false|'info'|'saveAuthGrant'|'fileAuthGrant'>(false)

    //兼容旧版（过段时间可以删了）
    function backCompat(){
        const legacyOrderbyKey = 'localConfig_userList_orderby'
        const legacyOrderby = localStorage.getItem(legacyOrderbyKey)
        if(legacyOrderby){
            orderby.value = legacyOrderby as UserListOrderBy
            localStorage.removeItem(legacyOrderbyKey)
        }
    }

    return {
        orderby,
        openingSelfEdit,
        backCompat
    }
},
{
    persist:{
        key: `${localConfigKeyPrefix}-userList`,
        pick: ['orderby']
    }
})