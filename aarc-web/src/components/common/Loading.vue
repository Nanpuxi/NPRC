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
import { CSSProperties, onMounted, onUnmounted, ref } from 'vue';

const showRetryBtn = ref<boolean>(false);
function retry(){
    location.reload()
}

const contentStyle = ref<CSSProperties>();
function cycle(){
    contentStyle.value = {
        left:'-300px',
        transition:'0s'
    }
    window.setTimeout(()=>{
        contentStyle.value = {
            left:'calc(100% + 80px)',
            transition:'1s'
        };
    },10)
}
var cycleTimer:number=0;
var showRetryTimer:number=0;
onMounted(()=>{
    cycle();
    cycleTimer = window.setInterval(cycle,1100);
    showRetryTimer = window.setTimeout(()=>{
        showRetryBtn.value = true;
    },5000)
})
onUnmounted(()=>{
    window.clearInterval(cycleTimer);
    window.clearTimeout(showRetryTimer)
})
</script>

<template>
    <div class="loading">
        <div :style="contentStyle" class="loadingContent"></div>
    </div>
    <div class="loading">
        <div :style="contentStyle" class="loadingContent"></div>
    </div>
    <div class="retry" v-show="showRetryBtn">
        <button class="minor" @click="retry">尝试重新加载</button>
    </div>
</template>

<style scoped>
    .retry{
        text-align: center;
        margin-top: 15px;
    }
    .loading{
        position: relative;
        background-color: #ccc;
        border:2px solid #ccc;
        height:1em;
        overflow: hidden;
        margin-top: 15px;
    }
    .loadingContent{
        position: absolute;
        top: 0px;
        bottom: 0px;
        width: 100px;
        background-color: white;
        box-shadow: 0px 0px 40px 40px white;
    }
</style>