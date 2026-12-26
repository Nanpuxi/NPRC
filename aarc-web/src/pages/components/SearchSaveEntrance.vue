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
import { onMounted, ref } from 'vue';
import { useSavesRoutesJump } from '../saves/routes/routesJump';
import { useRouter } from 'vue-router';

const router = useRouter()
const { searchSaveRoute } = useSavesRoutesJump()
const search = ref('')
function jump(){
    if(!search.value) return
    router.push(searchSaveRoute(search.value))
}

const recommendList = ref<string[]>([])
const hotSearch = import.meta.env.VITE_HotSearch as string|undefined
onMounted(()=>{
    if(hotSearch && typeof hotSearch == 'string'){
        if(hotSearch == '*'){
            recommendList.value = [
                '北京', '上海', '广州', '杭州', '成都', '武汉'
            ]
        }
        else {
            recommendList.value = hotSearch.split(',')
        }
    }
})
</script>

<template>
<div class="searchSave">
    <div class="inputContainer">
        <input v-model="search" placeholder="搜索存档名称" @keyup.enter="jump"/>
        <button @click="jump">搜索</button>
    </div>
    <div class="recommend" v-if="recommendList.length">
        <span>推荐搜索：</span>
        <span v-for="item in recommendList" :key="item" @click="search=item;jump()" class="recommend-item">
            {{ item }}
        </span>
    </div>
</div>
</template>

<style scoped lang="scss">
.searchSave{
    display: flex;
    flex-direction: column;
    align-items: center;
}
.recommend{
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    margin-top: 8px;
    font-size: 14px;
    overflow-x: auto;
    span{
        color: #666;
        white-space: nowrap;
    }
    .recommend-item{
        color: cornflowerblue;
        cursor: pointer;
        margin: 0px 3px;
        &:hover{
            text-decoration: underline;
        }
    }
}
.inputContainer{
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    gap: 8px;
    input{
        width: 200px;
        border: 2px solid cornflowerblue;
        padding: 3px;
    }
    button{
        padding: 5px 15px;
    }
    input, button{
        margin: 0px;
        border-radius: 5px;
        font-size: 18px;
    }
}
</style>