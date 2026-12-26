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
import { computed, ref } from 'vue';

const showReasons = ref<Set<string>>(new Set())
const showing =  computed(()=>{
    return showReasons.value.size > 0;
})
function setShowing(reason:string, value: boolean){
    if(value){
        showReasons.value.add(reason); 
    }else{
        showReasons.value.delete(reason);
    }
}

defineExpose({
    setShowing
});
</script>

<template>
<div class="wait" :class="{showing}">
    <div class="shadowDiv">
        <div class="spinner"></div>
    </div>
</div>
</template>

<style scoped lang="scss">
.wait{
    position: fixed;
    top:100vh;
    left: 0px;
    right: 0px;
    height: 100vh;
    z-index: 50000;
    transition: 0s;
}
.shadowDiv {
    position: fixed;
    left: 0px;
    right: 0px;
    height: 100px;
    bottom: -100px;
    z-index: 50001;
    box-shadow: 0px 0px 0px 0px black;
}
.spinner {
    position: absolute;
    top: 0px;
    border: 10px solid white;
    border-top: 10px solid cornflowerblue;
    box-sizing: border-box;
    left: calc(50% - 35px);
    width: 70px;
    height: 70px;
    border-radius: 1000px;
    animation: none;
}
.wait.showing{
    top:0px;
    .shadowDiv{
        box-shadow: 0px 0px 300px 100px black;
        transition: 0.5s;
        .spinner{
            transition: 0.5s;
            -webkit-animation: spin 2s cubic-bezier(0.9, 0.1, 0.1, 0.9) infinite;
            animation: spin 2s cubic-bezier(0.9, 0.1, 0.1, 0.9) infinite;
            top: -200px; 
            @keyframes spin {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(360deg); }
            }
        }
    }
}
</style>