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
import { ref, onMounted, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { UserFileDto, UserFileType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import Loading from '@/components/common/Loading.vue';
import InfiniteLoad from '@/components/common/InfiniteLoad.vue';
import UserFileUpload from '@/components/common/userFile/UserFileUpload.vue';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { useUserFileListLocalConfigStore } from '@/app/localConfig/userFileListLocalConfig';
import { userFileTypeOptions } from './userFileTypeOptions';
import { colorSetAuthoringName } from '@/pages/colorSetAuthoring/routes/routesNames';
import UserFiles from './component/UserFiles.vue';

const fileList = ref<UserFileDto[]>()
const api = useApiStore()
const router = useRouter()
const { userInfo } = useUserInfoStore()
const userFileListLocalConfig = useUserFileListLocalConfigStore()

const pageSize = 50
const skip = ref(0)
const noMore = ref(false)
const loadingMore = ref(false)
const search = ref(userFileListLocalConfig.selectedPrefix ? userFileListLocalConfig.selectedPrefix + '-' : '')
const activeSearch = ref('')
const prefixes = ref<string[]>([])
const selectedPrefix = ref(userFileListLocalConfig.selectedPrefix)
const orderby = ref(userFileListLocalConfig.orderby)
const selectedType = ref<UserFileType | null>(userFileListLocalConfig.selectedType)

async function loadFileList(reset = false){
    if(reset){
        fileList.value = undefined
        skip.value = 0
        noMore.value = false
        activeSearch.value = search.value
    }
    const res = await api.userFile.get(skip.value, pageSize, activeSearch.value || undefined, orderby.value, selectedType.value)
    if(res){
        if(reset || !fileList.value){
            fileList.value = res
        }else{
            fileList.value.push(...res)
        }
        if(res.length < pageSize){
            noMore.value = true
        }
        skip.value += res.length
    }
}

async function loadMore(){
    if(loadingMore.value || noMore.value) return
    loadingMore.value = true
    await loadFileList()
    loadingMore.value = false
}

async function loadPrefixes() {
    const res = await api.userFile.getPrefixes()
    if(res){
        prefixes.value = res
    }
}

watch(selectedPrefix, (newVal, oldVal) => {
    if(newVal !== oldVal){
        userFileListLocalConfig.selectedPrefix = newVal
        search.value = newVal ? newVal + '-' : ''
        loadFileList(true)
    }
})

watch(selectedType, (newVal, oldVal) => {
    if(newVal !== oldVal){
        userFileListLocalConfig.selectedType = newVal
        loadFileList(true)
    }
})

function onSelectType(type: UserFileType) {
    selectedType.value = type
}

watch(search, (newVal, oldVal) => {
    if(newVal !== oldVal){
        // 如果搜索框内容不再以当前选中的prefix开头，重置select
        const prefix = selectedPrefix.value
        if(prefix && !newVal.startsWith(prefix + '-')){
            selectedPrefix.value = ''
        }
    }
})

const uploadSidebar = useTemplateRef('uploadSidebar')

function startCreating(){
    uploadSidebar.value?.open()
}

function startCreatingColorSet(){
    router.push({ name: colorSetAuthoringName })
}

function onUploadSuccess(){
    loadFileList(true)
}

onMounted(async() => {
    await loadFileList(true);
    await loadPrefixes();
})
</script>

<template>
    <h1 class="h1WithBtns">
        我的资源
        <div v-if="!userInfo.isTourist">
            <button @click="startCreating">新上传</button>
            <button @click="startCreatingColorSet">新建颜色库</button>
        </div>
    </h1>
    <div v-if="!userInfo.isTourist" class="user-file-list-container">
        <div class="search-bar">
            <select v-model="orderby" @change="userFileListLocalConfig.orderby = orderby; loadFileList(true)">
                <option value="time">更新</option>
                <option value="name">名称</option>
            </select>
            <select v-model="selectedPrefix">
                <option value="">全部</option>
                <option v-for="prefix in prefixes" :key="prefix" :value="prefix">{{ prefix }}</option>
            </select>
            <select v-model="selectedType">
                <option :value="null">全部类型</option>
                <option v-for="opt in userFileTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
            <input v-model="search" @input="selectedPrefix = ''" @blur="loadFileList(true)" @keyup.enter="loadFileList(true)" placeholder="搜索资源名" />
            <button v-show="activeSearch" class="lite" @click="search='';loadFileList(true)">清空搜索</button>
        </div>
        <Loading v-if="!fileList"></Loading>
        <UserFiles
            v-else
            :files="fileList"
            :empty-text="activeSearch ? '未搜索到相关资源' : '暂无资源'"
            :allow-edit="true"
            @updated="loadFileList(true)"
            @select-type="onSelectType"
        />
        <InfiniteLoad
            v-if="fileList && fileList.length > 0"
            :loading="loadingMore"
            :no-more="noMore"
            :no-more-text="activeSearch ? `没有更多关于“${activeSearch}”的了` : '没有更多了'"
            @reach="loadMore"
        />
    </div>
    <div v-else class="user-file-list-container">
        <div class="empty-state">
            <p>为确保内容合规性，游客用户无法上传资源</p>
            <p>
                请确保已登录且转正为“正式用户”，如何转正参考“注册”页面的说明。
            </p>
            <p>
                但是：游客用户可使用其他人上传并选择公开的资源，请查看“资源广场”并在那里进行搜索和收藏
            </p>
        </div>
    </div>
    <UserFileUpload ref="uploadSidebar" :type="UserFileType.Icon" :on-success="onUploadSuccess" />
</template>

<style scoped lang="scss">
.search-bar{
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    margin: 10px 0px;
    gap: 8px;
    select {
        max-width: 100px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    input{
        width: 120px;
    }
    select, input {
        margin-left: 0px;
        margin-right: 0px;
    }
    @media (max-width: 600px){
        input{
            flex: 1 1 100%;
            width: auto;
        }
    }
}
.create-notice{
    display: flex;
    flex-direction: column;
    gap: 10px;
    p{
        text-indent: 1em;
    }
    a{
        color: inherit;
        text-decoration: underline;
    }
}

.user-file-list-container{
    .empty-state {
        text-align: center;
        padding: 60px 0px;
        color: #666;
        p{
            margin-bottom: 10px;
        }
    }
}
</style>
