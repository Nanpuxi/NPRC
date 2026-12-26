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
import { ref } from 'vue';

const props = defineProps<{
    release: ()=>void,
    save: ()=>Promise<void>
}>();
const noSave = ref<boolean>(false);
function ok(){
    if(noSave.value){
        props.release();
    }
    emits('ok')
}
async function clickSave(){
    await props.save()
    emits('ok')
}
const emits = defineEmits<{
    (e:'ok'):void
}>()
</script>

<template>
    <div class="unsavedWarning fixFill">
        <div class="background fixFill"></div>
        <div class="panel">
            <h2>警告</h2>
            <div>
                有未保存的更改，离开前应先保存
            </div>
            <div>
                <button @click="clickSave">点击保存</button>
            </div>
            <div class="noSave">
                <input v-model="noSave" type="checkbox"> 我要不保存直接离开
            </div>
            <div>
                <button :class="noSave?'danger':'ok'" @click="ok">OK</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.unsavedWarning{
    z-index: 20000;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
}
.background{
    background-color: black;
    opacity: 0.2;
}
input{
    width: 25px;
    height: 25px;
}
.panel{
    border-radius: 10px;
    box-shadow: 0 0 10px 0 black;
    height: 200px;
    width: 300px;
    background-color: white;
    z-index: 20001;
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    align-items: center;
    padding: 10px;
}
.noSave{
    display: flex;
    align-items: center;
    margin-top: 20px;
}
.fixFill{
  position: fixed;
  inset: 0px;
}
</style>