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
import { SaveDto } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { onMounted, ref } from 'vue';
import { WithIntroShow } from '@/utils/type/WithIntroShow';
import { useSavesRoutesJump } from './routes/routesJump';
import { useRouter } from 'vue-router';
import { useEnteredCanvasFromStore } from '@/app/globalStores/enteredCanvasFrom';
import { SaveListOrderBy, useSaveListLocalConfigStore } from '@/app/localConfig/saveListLocalConfig';
import { storeToRefs } from 'pinia';
import SaveList from './components/SaveList.vue';
import { decodeSaveId } from '@/utils/dataUtils/saveIdCodec';

const api = useApiStore()
const { searchSaveRoute, mySavesRoute } = useSavesRoutesJump()
const router = useRouter()
const searchInit = router.currentRoute.value.query["s"] as string|undefined
const orderbyInit = router.currentRoute.value.query["o"] as string|undefined

const search = ref<string|undefined>(searchInit)
const { searchOrderby:orderBy } = storeToRefs(useSaveListLocalConfigStore())
if(orderbyInit) orderBy.value = orderbyInit as SaveListOrderBy
const pageIdx = ref(0)

const searchRes = ref<WithIntroShow<SaveDto>[]>()
const searchedUsing = ref<string>()
const searchedUsingOrderBy = ref<string>()
async function load() {
    if(!search.value){
        searchedUsing.value = search.value
        searchedUsingOrderBy.value = orderBy.value
        searchRes.value = []
        return
    }
    if(search.value === searchedUsing.value
        && orderBy.value === searchedUsingOrderBy.value)
    {
        return
    }
    // id搜索：需 id: 前缀（冒号中英文皆可），后接三种 id 形式之一（旧版纯数字、a开头5位编码、10位编码）
    const idMatch = /^id[:：]\s*(.+)$/i.exec(search.value.trim())
    let query = search.value
    if (idMatch) {
        const decodedId = decodeSaveId(idMatch[1].trim())
        if (decodedId !== undefined)
            query = `id:${decodedId}`
    }
    else if(search.value.length > 10){
        search.value = search.value.slice(0, 10)
    }
    searchRes.value = undefined
    const res = await api.save.search(query, orderBy.value, pageIdx.value)
    if(res){
        searchRes.value = res
        searchedUsing.value = search.value
        searchedUsingOrderBy.value = orderBy.value
        await router.replace(searchSaveRoute(search.value, orderBy.value))
        setEnteredFrom()
    }
}

// SaveList 的信息设置侧栏完成编辑后触发 refresh，需强制重新搜索（load 有去重逻辑）
async function reloadAfterEdit() {
    searchedUsing.value = undefined
    await load()
}

async function fork(id?: number) {
    const resp = await api.save.fork(id)
    if (resp) {
        router.push(mySavesRoute())
    }
}

const { setEnteredFrom } = useEnteredCanvasFromStore()
onMounted(()=>{
    setEnteredFrom()
    if(search.value){
        load()
    }else{
        searchRes.value = []
    }
})
</script>

<template>
<h1 class="h1WithBtns">
    <div>搜索存档</div>
    <div class="searchControl">
        <div>
            <button v-show="search" class="lite" @click="search=undefined;load()">清空</button>
            <input v-model="search" class="saveSearchInput" placeholder="搜索存档名或id" @blur="load" @keyup.enter="load"/>
        </div>
        <select v-model="orderBy" @change="load">
            <option :value="'active'">最新更新</option>
            <option :value="'sta'">车站最多</option>
            <option :value="'line'">线路最多</option>
        </select>
    </div>
</h1>
<SaveList :saves="searchRes" :is-mine="false" :show-owner="true" :show-fork="true"
    @refresh="reloadAfterEdit" @fork="fork">
    <template #status>
        <tr v-if="search != searchedUsing" class="searchStatus">
            <td colspan="5">点击输入框外任意处搜索</td>
        </tr>
        <tr v-else-if="!search && searchRes?.length===0" class="searchStatus">
            <td colspan="5">请输入搜索关键词；按id搜索请加“id:”前缀，支持数字或编码id</td>
        </tr>
        <tr v-else-if="searchRes?.length===0" class="searchStatus">
            <td colspan="5">无匹配结果</td>
        </tr>
        <tr v-else class="searchStatus">
            <td colspan="5">
                {{ searchRes?.length }}个结果
                {{ searchRes?.length == 50 ? '（仅显示当前排序前50个）' : '' }}
            </td>
        </tr>
    </template>
</SaveList>
</template>

<style scoped lang="scss">
.searchStatus{
    color: #666;
    font-size: 16px;
}
@media screen and (max-width: 600px) {
    .searchStatus td{
        text-align: left;
    }
}
</style>
