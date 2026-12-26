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
import { nextTick, onMounted, ref, useTemplateRef } from 'vue';

const props = defineProps<{texts:string[]}>();
const selectedTab = ref<number>(0);
function switchTo(idx:number){
    selectedTab.value = idx;
    var counter = 0;
    for(var e of tabs){
        if(counter==idx){
            if(e.tagName.toLowerCase()=='table'){
                (e as HTMLElement).style.display='table'
            }else{
                (e as HTMLElement).style.display='block'
            }
        }else{
            (e as HTMLElement).style.display='none'
        }
        counter++;
    }
    emit('switch',idx);
}
const emit = defineEmits<{
    (e:'switch',idx:number):void
}>();
var tabs:HTMLCollection;
const tabsContainer = useTemplateRef("tabsContainer")
onMounted(async ()=>{
    //可能子代组件没挂载好导致获取不到，必须等到下一个tick再执行
    await nextTick();
    if(tabsContainer.value){
        tabs = tabsContainer.value?.children;
    }
    switchTo(0);
})
</script>

<template>
    <div class="switchingTabs">
        <div class="controls">
            <div v-for="t,idx in props.texts" @click="switchTo(idx)" :class="{selected:idx==selectedTab}">
                {{ t }}
            </div>
        </div>
        <div class="tabsContainer" ref="tabsContainer">
            <slot></slot>
        </div>
    </div>
</template>

<style scoped>
.tabsContainer{
    position: relative;
}
.switchingTabs{
    display: flex;
    flex-direction: column;
    background-color: #fff;
    gap:5px
}
.controls>div:hover{
    color: #333;
    background-color: #eee;
    border-bottom: 4px solid #aaa;
}
.controls>div.selected{
    color: cornflowerblue;
    border-bottom: 4px solid cornflowerblue;
    font-weight: bold;
    background-color: rgb(237, 243, 255);
}
.controls>div{
    flex-grow: 1;
    padding: 10px 4px 10px 3px;
    color:#333;
    border-bottom: 4px solid #ccc;
    text-align: center;
    cursor: pointer;
    flex-basis: 10px;
    border-radius: 5px 5px 0px 0px;
    transition: 0.2s;
}
.controls{
    display: flex;
    flex-direction: row;
    justify-content:space-around;
    align-items: center;
    user-select: none;
    background-color: #f6f6f6;
}
</style>