<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script setup lang="ts">
import { computed, ref } from 'vue';
import { UserFileDto, UserFavoriteType, UserFileType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import SideBar from 'aarc-core/components/common/SideBar.vue';
import { useUserFileFavoriteStore } from 'aarc-core/models/stores/utils/userFileFavoriteStore';
import { buildUserFileContentUrl } from '@/utils/userFileUrl';

const api = useApiStore()
const { showPop } = useUniqueComponentsStore()
const userFileFavoriteStore = useUserFileFavoriteStore()
const sidebar = ref<InstanceType<typeof SideBar>>()
const search = ref('')
const files = ref<UserFileDto[]>()
const loading = ref(false)
const urlBase = import.meta.env.VITE_ApiUrlBase

// core 打开收藏夹时传入的过滤类型（fileType 字符串 → 后端枚举）
const fileTypeFilter = computed<UserFileType | undefined>(() => {
    const ft = userFileFavoriteStore.pickFileType
    if (ft === 'lineStyle')
        return UserFileType.LineStyle
    if (ft === 'staStyle')
        return UserFileType.StaStyle
    if (ft === 'tagStyle')
        return UserFileType.TagStyle
    if (ft === 'customTool')
        return UserFileType.CustomTool
    if (ft === 'colorSet')
        return UserFileType.ColorSet
    if (ft === 'icon')
        return UserFileType.Icon
    return undefined
})
const fileTypeFilterLabel = computed(() => {
    if (fileTypeFilter.value === UserFileType.LineStyle)
        return '仅显示线路样式资源'
    if (fileTypeFilter.value === UserFileType.StaStyle)
        return '仅显示车站样式资源'
    if (fileTypeFilter.value === UserFileType.TagStyle)
        return '仅显示文本标签样式资源'
    if (fileTypeFilter.value === UserFileType.CustomTool)
        return '仅显示自定义工具资源'
    if (fileTypeFilter.value === UserFileType.ColorSet)
        return '仅显示颜色库资源'
    if (fileTypeFilter.value === UserFileType.Icon)
        return '仅显示图标资源'
    return undefined
})
let lastLoadedFilter: UserFileType | undefined

async function load() {
    loading.value = true
    lastLoadedFilter = fileTypeFilter.value
    const searchVal = search.value.trim() || undefined
    const res = await api.userFavorite.getUserFiles(
        UserFavoriteType.UserFile, searchVal, 0, 30, fileTypeFilter.value ?? null)
    if (res) {
        files.value = res
    }
    loading.value = false
}

function open() {
    sidebar.value?.extend()
    if (!files.value || lastLoadedFilter !== fileTypeFilter.value) {
        load()
    }
}

userFileFavoriteStore.initOpenFavoritesSidebar(open)

function onSearchInput() {
    if (!search.value.trim()) {
        load()
    }
}

function select(file: UserFileDto) {
    // 固定链接由 web 拼接（core 不接触 uniqueName → URL 的映射）；存量资源无 uniqueName 时为 undefined
    const contentUrl = file.uniqueName ? buildUserFileContentUrl(file.uniqueName) : undefined
    // 一次性取用意图（如"选为数据源"）优先；否则走 core 注册的全局回调（图标）
    const consumed = userFileFavoriteStore.notifyFileSelected(file, contentUrl)
    if (!consumed)
        showPop('已添加', 'success')
    // 消费方要求时取用后立即关闭；否则保持打开以连续取用
    if (userFileFavoriteStore.pickCloseOnSelect)
        sidebar.value?.fold()
}

defineExpose({ open })
</script>

<template>
    <SideBar ref="sidebar">
        <h1>收藏的资源</h1>
        <div v-if="fileTypeFilterLabel" class="filter-tip">{{ fileTypeFilterLabel }}</div>
        <div class="search-control">
            <input
                v-model="search"
                @input="onSearchInput"
                @blur="load"
                @keyup.enter="load"
                placeholder="搜索收藏的资源"
            />
        </div>
        <div v-if="loading" class="loading-tip">加载中...</div>
        <div v-else class="file-list">
            <div v-if="files?.length === 0" class="empty-state">暂无收藏的资源</div>
            <div v-for="file in files" :key="file.id" class="file-item">
                <img class="file-thumb" :src="urlBase + file.urlThumb" :alt="file.displayName" />
                <span class="file-name" :title="file.displayName">{{ file.displayName || '未命名文件' }}</span>
                <button class="lite confirm" @click="select(file)">取用</button>
            </div>
        </div>
    </SideBar>
</template>

<style scoped lang="scss">
.filter-tip {
    font-size: 12px;
    color: #666;
    margin-bottom: 6px;
}
.search-control {
    margin-bottom: 10px;
    input {
        width: 100%;
        box-sizing: border-box;
    }
}
.loading-tip {
    text-align: center;
    padding: 40px 0;
    color: #999;
}
.empty-state {
    text-align: center;
    padding: 40px 0;
    color: #999;
}
.file-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.file-item {
    display: flex;
    align-items: center;
    gap: 10px;
}
.file-thumb {
    width: 30px;
    height: 30px;
    object-fit: cover;
    flex-shrink: 0;
}
.file-name {
    width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex-grow: 1;
}
</style>
