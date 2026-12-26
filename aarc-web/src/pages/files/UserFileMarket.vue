<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script lang="ts" setup>
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { UserFileDto, UserFileType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { storeToRefs } from 'pinia';
import { useUserFileMarketLocalConfigStore } from '@/app/localConfig/userFileMarketLocalConfig';
import Loading from '@/components/common/Loading.vue';
import InfiniteLoad from '@/components/common/InfiniteLoad.vue';
import { userFileTypeOptions } from './userFileTypeOptions';
import UserFiles from './component/UserFiles.vue';

const api = useApiStore()
const { userInfo } = storeToRefs(useUserInfoStore())
const marketLocalConfig = useUserFileMarketLocalConfigStore()

const pageSize = 30
const fileList = ref<UserFileDto[]>()
const skip = ref(0)
const noMore = ref(false)
const loadingMore = ref(false)
const search = ref('')
const activeSearch = ref('')
const orderby = ref(marketLocalConfig.orderby)
const selectedType = ref<UserFileType | null>(marketLocalConfig.selectedType)
const excludeOwn = ref(false)

async function loadFileList(reset = false) {
    if (loadingMore.value) return
    loadingMore.value = true
    if (reset) {
        skip.value = 0
        noMore.value = false
        activeSearch.value = search.value.trim()
    }
    const res = await api.userFile.search(
        activeSearch.value || undefined, orderby.value,
        skip.value, pageSize, selectedType.value, excludeOwn.value, false)
    if (res) {
        if (reset || !fileList.value) {
            fileList.value = res
        } else {
            fileList.value.push(...res)
        }
        if (res.length < pageSize) {
            noMore.value = true
        }
        skip.value += res.length
    }
    loadingMore.value = false
}

function clearSearch() {
    search.value = ''
    loadFileList(true)
}

function onSearchOwner(name: string) {
    search.value = `u:${name}`
    loadFileList(true)
}

function onSelectType(type: UserFileType) {
    selectedType.value = type
    marketLocalConfig.selectedType = type
    loadFileList(true)
}

const route = useRoute()

onMounted(() => {
    // 支持从其他页面跳入并直接发起搜索（如首页热门资源点击所有者：?search=u:用户名）
    const q = route.query.search
    if (typeof q === 'string' && q.trim()) {
        search.value = q.trim()
    }
    loadFileList(true)
})
</script>

<template>
    <h1>资源广场</h1>
    <div class="user-file-market-container">
        <div class="search-bar">
            <select v-model="orderby" @change="marketLocalConfig.orderby = orderby; loadFileList(true)">
                <option value="time">最新</option>
                <option value="fav">收藏最多</option>
                <option value="favRecent">收藏暴增</option>
                <option value="name">名称</option>
            </select>
            <select v-model="selectedType" @change="marketLocalConfig.selectedType = selectedType; loadFileList(true)">
                <option :value="null">全部类型</option>
                <option v-for="opt in userFileTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
            <input v-model="search" @blur="loadFileList(true)" @keyup.enter="loadFileList(true)" placeholder="搜索资源名" />
            <label v-if="userInfo.id" class="exclude-own">
                <input type="checkbox" v-model="excludeOwn" @change="loadFileList(true)" />
                排除自己
            </label>
            <button v-show="activeSearch" class="lite" @click="clearSearch">清空搜索</button>
        </div>
        <Loading v-if="!fileList"></Loading>
        <UserFiles
            v-else
            :files="fileList"
            :empty-text="activeSearch ? '未搜索到相关资源' : '暂无可浏览的资源'"
            :allow-edit="false"
            :show-time-ago="orderby === 'time'"
            @search-owner="onSearchOwner"
            @select-type="onSelectType"
        />
        <InfiniteLoad
            v-if="fileList && fileList.length > 0"
            :loading="loadingMore"
            :no-more="noMore"
            :no-more-text="activeSearch ? `没有更多关于“${activeSearch}”的了` : '没有更多了'"
            @reach="loadFileList()"
        />
        <div class="usage-hint">
            此处会显示你可见的公开资源，收藏后，你可以在编辑器内“从收藏添加”它们<br/>
            小提示：搜索框输入“u:用户名”可只看该用户的资源，点击卡片上的用户名亦可<br/>
            点击简介部分可显示完整简介
        </div>
    </div>
</template>

<style scoped lang="scss">
.search-bar{
    display: flex;
    justify-content: flex-end;
    align-items: center;
    flex-wrap: wrap;
    margin: 10px 0px;
    gap: 8px;
    select {
        max-width: 120px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    input{
        width: 160px;
    }
    select, input, button {
        margin-left: 0px;
        margin-right: 0px;
    }
    button.lite{
        text-decoration: underline;
    }
    .exclude-own{
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        color: #666;
        white-space: nowrap;
        cursor: pointer;
        input{
            width: auto;
            margin: 0;
            cursor: pointer;
        }
    }
    @media (max-width: 600px){
        justify-content: flex-start;
        input:not([type="checkbox"]){
            flex: 1 1 100%;
            width: auto;
        }
    }
}
.usage-hint{
    color: #999;
    text-align: center;
    margin: 20px;
}
</style>
