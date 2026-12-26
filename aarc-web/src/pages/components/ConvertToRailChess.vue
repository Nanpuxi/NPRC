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
import { SaveDto } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import SideBar from 'aarc-core/components/common/SideBar.vue';
import { ref } from 'vue';

const props = defineProps<{
    save:SaveDto
}>()
const api = useApiStore()
const { showPop } = useUniqueComponentsStore()
const rcInstance = import.meta.env.VITE_RailChess

/** 上传存档数据到railChess实例，接口格式参考railChess项目 */
async function uploadToRailChess(){
    if(!rcInstance || typeof rcInstance != 'string' || !props.save.id)
        return
    const saveData = await api.save.loadData(props.save.id, false)
    if(!saveData){
        showPop('未能获取存档数据', 'failed')
        return
    }
    let url = rcInstance
    if (!url.endsWith('/'))
        url += '/'
    url += 'api/AarcConvert/UploadSave'
    const file = new Blob([saveData], { type: "application/json" });
    const formData = new FormData();
    formData.append("save", file, 'aarc-save.json')
    const resp = await fetch(url, {
        method: 'POST',
        body: formData
    })
    let respObj;
    try{
        respObj = await resp.json()
    }
    catch{
        showPop('rc接口返回异常(解析失败)', 'failed')
        return
    }
    if(typeof respObj != 'object'){
        showPop('rc接口返回异常(非对象)', 'failed')
        return
    }
    const { data, errmsg } = respObj
    if(typeof data?.md5 == 'string'){
        showPop('上传成功！', 'success')
        const sourceDomain = window.location.host
        let targetHost = rcInstance
        if(!targetHost.endsWith('/'))
            targetHost += '/'
        const redirectUrl = `${targetHost}#/aarcConverter?md5=${data.md5}&sourceDomain=${encodeURIComponent(sourceDomain)}&sourceId=${props.save.id}`
        window.open(redirectUrl, '_blank')
    }
    else{
        showPop('rc: ' + errmsg || 'rc接口返回异常(无md)', 'failed')
    }
}

const sidebar = ref<InstanceType<typeof SideBar>>()
function extend(){
    sidebar.value?.extend()
}
defineExpose({extend})
</script>

<template>
<SideBar ref="sidebar">
    <h1>转换为轨交棋棋盘</h1>
    <template v-if="rcInstance">
        <div class="smallNote">
            轨交棋是一款多人在线策略游戏，玩家可以在地铁图按线路上移动，占领车站，堵截其他玩家的行动，最终获取最高分数赢得胜利<br/>
            转换前，请确保在<a :href="rcInstance" target="_blank">轨交棋平台</a>中注册了账号<br/>
            不用担心：该操作不会泄露 aarc 存档文件
        </div>
        <button @click="uploadToRailChess" class="upload-btn">上传存档并跳转</button>
    </template>
    <div v-else class="smallNoteVital">
        请在env文件中配置轨交棋实例域名
    </div>
</SideBar>
</template>

<style lang="scss" scoped>
.upload-btn {
    display: block;
    margin: auto;
    margin-top: 20px;
}
a{
    text-decoration: underline;
}
</style>