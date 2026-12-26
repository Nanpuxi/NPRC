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
import { useRouter } from 'vue-router';
import { TopbarModel, TopbarModelItem } from '@/app/topbar/topbarModel';

const router = useRouter();
defineProps<{
    data: TopbarModel
}>();
function clickHandler(item: TopbarModelItem){
    if(item.beforeJump)
        item.beforeJump()
    if(item.link)
        router.push(item.link);
}
</script>
<template>
<div class="topbarBodyHorizontal">
    <div v-for="i in data.items" class="topbarItem">
        <div class="topbarText" @click="clickHandler(i)">
            {{ i.title }}
        </div>
        <div v-if="i.children" class="topbarSubItemList">
            <div v-for="si in i.children" @click="clickHandler(si)">
                {{ si.title }}
            </div>
        </div>
    </div>
</div>
</template>

<style scoped lang="scss">
.notifExists{
    position: absolute;
    top: 6px;
    right: 6px;
}
.topbarBodyHorizontal{
    display: flex;
    justify-content: left;
    align-items: center;
    user-select: none;
    border-left: 1px solid #aaa;
    padding-left: 10px;
}
.topbarText {
    cursor: pointer;
    font-size: 20px;
    color: #333;
    padding: 6px 10px 6px 10px;
}
.topbarItem{
    position: relative;
    border-radius: 4px;
    &:hover{
        background-color: rgb(213, 213, 213);
        .topbarSubItemList{
            display: block;
        }
        .topbarText{
            color: black;
        }
    }
}
.topbarSubItemList{
    position: absolute;
    white-space: nowrap;
    display: none;
    top: 38px;
    left: -3px;
    min-width: 100px;
    background-color: white;
    box-shadow: 0 0 5px 0 rgba(0,0,0,0.8);
    border-radius: 5px;
    padding: 5px;
    div{
        cursor: pointer;
        font-size: 18px;
        color: #888;
        border-radius: 4px;
        margin: 4px;
        padding: 10px;
        &:hover {
            color: #333;
            background-color: rgb(213, 213, 213);
        }
    }
}
</style>