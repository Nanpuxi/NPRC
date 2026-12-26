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
import { UserFileType } from "@/app/com/apiGenerated";

export type HotUserFilesOrderBy = 'favRecent' | 'fav' | 'time'
export const defaultHotUserFilesOrderby: HotUserFilesOrderBy = 'favRecent'
export const defaultHotUserFilesType: UserFileType | null = UserFileType.StaStyle

export const useHomePageLocalConfigStore = defineStore('homePageLocalConfig', ()=>{
    const upgradeGuideDisplay = ref<boolean>(true)
    /** 首页 hero 轮播自动播放完成的时间戳（ms），0 表示尚未播放完 */
    const heroAutoPlayedAt = ref<number>(0)
    /** 首页热门资源横排的排序方式 */
    const hotUserFilesOrderby = ref<HotUserFilesOrderBy>(defaultHotUserFilesOrderby)
    /** 首页热门资源横排的资源类型筛选（null 为全部类型） */
    const hotUserFilesType = ref<UserFileType | null>(defaultHotUserFilesType)
    return {
        upgradeGuideDisplay,
        heroAutoPlayedAt,
        hotUserFilesOrderby,
        hotUserFilesType
    }
},
{
    persist:{
        key: `${localConfigKeyPrefix}-homePage`
    }
})
