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
import { onMounted, ref, computed, watch, useTemplateRef } from 'vue';
import { useApiStore } from '@/app/com/apiStore';
import { appVersionCheck } from '@/app/appVersionCheck';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { useEnteredCanvasFromStore } from '@/app/globalStores/enteredCanvasFrom';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { useRouter } from 'vue-router';
import { useSavesRoutesJump } from './routes/routesJump';
import { guideInfo } from 'aarc-core/app/guideInfo';
import folderIcon from '@/assets/ui/folder.svg';
import SaveList from './components/SaveList.vue';
import { WithIntroShow } from '@/utils/type/WithIntroShow';
import { SaveDto } from '@/app/com/apiGenerated';

const saveList = ref<WithIntroShow<SaveDto>[]>()
const api = useApiStore();
const router = useRouter()
const { mySavesRoute, saveFoldersRoute } = useSavesRoutesJump()
const userInfoStore = useUserInfoStore()
const props = defineProps<{
    uid?: string
}>()
const uidNum = computed<number>(() => {
    const uid = parseInt(props.uid || '')
    if (isNaN(uid)) {
        return 0
    }
    if (uid && userInfoStore.userInfo.id === uid) {
        return 0
    }
    return uid
})
const isMine = computed<boolean>(() => uidNum.value === 0)
watch(uidNum, () => load(false))

const skip = ref(0)
const hasMore = ref(false)
const loading = ref(false)
const pageSize = 30

const ownerName = ref<string>()
async function load(append: boolean = false) {
    loading.value = true
    setEnteredFrom()
    if (!append) {
        saveList.value = undefined
        skip.value = 0
        hasMore.value = false
    }
    if (uidNum.value > 0) {
        const ownerInfo = await api.user.getInfo(uidNum.value)
        ownerName.value = ownerInfo?.name || '??'
    } else {
        ownerName.value = '我'
    }
    const res = await api.save.getMySaves(uidNum.value, skip.value, pageSize)
    const list = (res?.saves || []).map(s => ({ ...s, introShow: false }))
    if (append && saveList.value) {
        saveList.value = [...saveList.value, ...list]
    } else {
        saveList.value = list
    }
    hasMore.value = res?.hasMore ?? false
    loading.value = false
}

async function loadMore() {
    if (loading.value || !hasMore.value) return
    skip.value += pageSize
    await load(true)
}

async function fork(id?: number) {
    const resp = await api.save.fork(id)
    if (resp) {
        showPop('另存成功', 'success')
        router.push(mySavesRoute())
    }
}

const saveListRef = useTemplateRef('saveListRef')
const { setEnteredFrom } = useEnteredCanvasFromStore()
const uniqueComponents = useUniqueComponentsStore()
const showPop = uniqueComponents.showPop

onMounted(async () => {
    await load()
    await appVersionCheck()
})
</script>

<template>
    <h1 v-if="ownerName" class="h1WithBtns">
        <span v-if="isMine">我的存档</span>
        <span v-else><span class="ownerNameInH1">{{ ownerName }}</span>的存档</span>
        <div v-if="isMine">
            <RouterLink :to="saveFoldersRoute()">
                <img :src="folderIcon" class="folder-nav-icon" title="我的目录" />
            </RouterLink>
            <button @click="saveListRef?.startCreating">新建</button>
        </div>
    </h1>
    <SaveList ref="saveListRef" :saves="saveList" :is-mine="isMine" :show-fork="!isMine" :show-comment="isMine" @refresh="load(false)"
        @fork="fork">
    </SaveList>

    <div v-if="hasMore" class="load-more-area">
        <button :disabled="loading" @click="loadMore">
            {{ loading ? '加载中...' : '加载更多' }}
        </button>
    </div>

    <div v-if="guideInfo.findHelp" style="color: #666; font-size: 14px; text-align: center; margin-top: 10px;">
        遇到问题：{{ guideInfo.findHelp }}
    </div>
</template>

<style scoped lang="scss">
.ownerNameInH1 {
    letter-spacing: normal;
    margin-right: 0.1em;
}

.folder-nav-icon {
    width: 28px;
    height: 28px;
    color: #f0c040;
    cursor: pointer;
    margin-right: 8px;
    vertical-align: middle;

    &:hover {
        opacity: 0.8;
    }
}

.load-more-area {
    text-align: center;
    margin: 20px 0;

    button {
        padding-left: 24px;
        padding-right: 24px;
    }
}
</style>
