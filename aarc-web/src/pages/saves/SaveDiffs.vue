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
import { SaveDiffDto } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { computed, onMounted, ref } from 'vue';
import { decompressFromBase64 } from 'lz-string'
import { useRoute } from 'vue-router';
import { JsonViewer } from '@anilkumarthakur/vue3-json-viewer';

const route = useRoute()
const api = useApiStore()
const { showPop } = useUniqueComponentsStore()
const saveIdNum = computed(()=>parseInt(route.query['saveId']?.toString() ?? '0'))
const userIdNum = computed(()=>parseInt(route.query['userId']?.toString() ?? '0'))

type SaveDtoShow = SaveDiffDto & {show?:boolean, obj?:any}
type SaveDtoShowRow = SaveDtoShow | {id:number, obj?:any, isObjRow:true}

const diffs = ref<Array<SaveDtoShow>>([])
const noMore = ref(false)
const zero = computed(()=>noMore.value && diffs.value.length==0)
let loading = false
const takeCount = 10
async function load(init:boolean) {
    if(loading) return
    loading = true
    const res = await api.save.getDiffs(saveIdNum.value, userIdNum.value, diffs.value.length, takeCount)
    if(res){
        diffs.value.push(...res)
        if(res.length == 0){
            if(!init)
                showPop('没有更多了', 'warning')
            noMore.value = true
        }
        else if(res.length < takeCount){
            noMore.value = true
        }
    }
    loading = false
}

const rows = computed<Array<SaveDtoShowRow>>(()=>{
    const rows:Array<SaveDtoShowRow> = []
    for(const d of diffs.value){
        d.id ??= Math.random()
        rows.push(d)
        if(d.show){
            rows.push({id: -d.id, obj: d.obj ?? {error:'加载中'}, isObjRow: true})
        }
    }
    return rows
})

// 展开前先异步解码（DecompressionStream 是 async API，不能在 computed 里同步做）
async function toggle(r:SaveDtoShowRow){
    if('isObjRow' in r)
        return
    if(!r.show && r.obj === undefined)
        r.obj = await dataDisplay(r.lzJsonDataBase64)
    r.show = !r.show
}

const browserTooOldError = 'browserTooOld'
async function dataDisplay(dataBase64?:string){
    if(!dataBase64)
        return {error:'缺少值'}
    try{
        const json = await decodeDiffData(dataBase64)
        return JSON.parse(json)
    }
    catch(e){
        if(e instanceof Error && e.message === browserTooOldError)
            return {error:'当前浏览器版本过旧，无法查看改动记录'}
        return {error:'解析异常'}
    }
}

// 双格式兼容：新数据为 gzip（头字节 1F 8B，与后端 SaveDiffService.Package 对应），
// 存量旧数据为 lz-string（diff JSON 根恒为 '{'，LZ 首字节恒为 0x37，两种格式无歧义）
async function decodeDiffData(dataBase64:string):Promise<string>{
    const bytes = base64ToBytes(dataBase64)
    if(bytes.length >= 2 && bytes[0] === 0x1F && bytes[1] === 0x8B){
        if(!('DecompressionStream' in window))
            throw new Error(browserTooOldError)
        const stream = new Blob([bytes.buffer as ArrayBuffer]).stream()
            .pipeThrough(new DecompressionStream('gzip'))
        return await new Response(stream).text()
    }
    return decompressFromBase64(dataBase64)
}

function base64ToBytes(b64:string):Uint8Array{
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for(let i=0;i<bin.length;i++)
        bytes[i] = bin.charCodeAt(i)
    return bytes
}

onMounted(async()=>{
    await load(true)
})
</script>

<template>
<h1>访客编辑记录</h1>
<div class="smallNote diff-usage">
    {{ zero ? '暂无访客编辑记录（自己的编辑不会有记录）' : '注：您无需看懂这里的数据，仅需在存档遭到恶意破坏时，将本页面链接发给管理员即可。' }}
</div>
<div v-if="!zero" class="wideTableContainer">
    <table class="fullWidth"><tbody>
        <tr>
            <th style="width: 90px;">时间</th>
            <th style="width: 120px;">用户</th>
            <th style="min-width: 50px;"></th>
        </tr>
        <tr v-for="r in rows" :key="r.id">
            <td colspan="3" v-if="'isObjRow' in r">
                <JsonViewer :data="r.obj" :dark-mode="true"/>
            </td>
            <template v-else>
                <td class="diff-time">{{ r.time }}</td>
                <td>
                    {{ r.userName }}
                    <div class="user-id">—{{r.userId}}—</div>
                </td>
                <td class="toggle-td" @click="toggle(r)">
                    <div>{{ r.length }}</div>
                    <button class="lite">{{ r.show ? '点击收起' : '点击展开' }}</button>
                </td>
            </template>
        </tr>
        <tr v-if="!noMore">
            <td colspan="3">
                <button class="minor" @click="load(false)">加载更多</button>
            </td>
        </tr>
    </tbody></table>
</div>
</template>

<style lang="scss" scoped>
.diff-usage{
    margin: 10px 0px;
    padding: 10px;
    background-color: #f7f7f7;
}
.diff-time{
    font-size: 14px;
}
.user-id{
    font-size: 14px;
    color: #999;
    margin-top: 2px;
}
.toggle-td{
    &:hover{
        cursor: pointer;
        background-color: #ddd;
        button{
            text-decoration: underline;
        }
    }
}
td{
    &:deep(button){
        margin-top: 0px;
        margin-bottom: 0px;
    }
    &:deep(.jv-children){
        margin-left: 0px;
        padding-left: 24px;
    }
    &:deep(.jv-root-controls){
        display: none;
    }
    @media screen and (max-width: 800px) {
        :deep(.jv-children){
            padding-left: 12px;
        }
    }
}
</style>