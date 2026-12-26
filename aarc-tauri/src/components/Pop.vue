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
// 极简全局弹窗：支持多条消息同时弹出（按序堆叠、互不遮挡），到时自动消失，点击可立即关闭。
// 行为约定见 aarc-core/README.md「回调注入接口」一节。
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { BoxType } from 'aarc-core/components/common/types/pop';

const rightDefault = -200;
const height = 70;
const top = 40;

interface msgBox {
    right: number,
    msg: string,
    created: number,
    type: BoxType
}
const boxes = ref<msgBox[]>([])

function show(msg: string, type: BoxType) {
    const newBox: msgBox = {
        right: rightDefault,
        msg: msg,
        created: Number(new Date()),
        type
    };
    boxes.value.push(newBox)
}
function refresh() {
    if(boxes.value.length==0){
        return;
    }
    const now = Number(new Date());
    boxes.value.filter(x=>{
        return now - x.created < 2000 && now-x.created>100
    }).forEach((b)=>{
        b.right = 0
    });
    boxes.value.filter(x=>{
        return now - x.created >= 2000
    }).forEach((b)=>{
        b.right = rightDefault
    });
    boxes.value = boxes.value.filter(x=>{
        return now-x.created <= 2500
    });
}
function remove(idx:number){
    boxes.value.splice(idx, 1);
}

let interval:number;
onMounted(()=>{
    interval = window.setInterval(refresh,50)
})
onBeforeUnmount(()=>{
    clearInterval(interval);
})

defineExpose({ show })
</script>

<template>
    <div v-for="box,index in boxes" :key="box.created" @click="remove(index)" class="box" :style="{
        right: `calc(${box.right}px + env(safe-area-inset-right, 0px))`,
        width: (-rightDefault) + 'px',
        top: `calc(${height*index + top}px + env(safe-area-inset-top, 0px))`
         }" :class="box.type">
        <div>
            {{ box.msg }}
        </div>
    </div>
</template>

<style scoped lang="scss">
.box {
    position: fixed;
    top: 100px;
    right:-200px;
    height: 60px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: 0.5s;
    margin: 0px;
    color:white;
    z-index: 1000000;
    div{
        max-width: 180px;
        color:white;
        word-break: break-all;
        white-space: pre-wrap;
    }
    &.success{
        background-color: #339933;
    }
    &.failed{
        background-color: #cc2222;
    }
    &.info{
        background-color: #666666;
    }
    &.warning{
        background-color: rgb(255, 132, 0);
        color:black;
    }
}
</style>
