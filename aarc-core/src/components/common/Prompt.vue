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
import { computed, onMounted, ref } from 'vue';

const props = withDefaults(defineProps<{
    bgClickClose?: boolean,
    closeBtn?: string|true,
    closeBtnDelay?: number
}>(), {
    bgClick: false,
    closeBtn: undefined,
    closeBtnDelay: 0
})
const emit = defineEmits<{
    (e:'close'): void
}>()

const closeBtnText = computed(()=>{
    if(typeof props.closeBtn == 'string')
        return props.closeBtn
    return '我知道了'
})
const closeBtnActive = ref(false)
const closeBtnCountDown = ref<number>(100)
function handleCloseBtnClick(){
    if(!closeBtnActive.value)
        return
    emit('close')
}
function initCloseBtn(){
    if(!props.closeBtn)
        return
    if(props.closeBtnDelay){
        closeBtnActive.value = false
        closeBtnCountDown.value = Math.round(props.closeBtnDelay)
        let timer = window.setInterval(()=>{
            closeBtnCountDown.value--
            if(closeBtnCountDown.value < 0){
                closeBtnActive.value = true
                window.clearInterval(timer)
            }
        }, 1000)
    }else{
        closeBtnActive.value = true
        closeBtnCountDown.value = -1
    }
}

onMounted(()=>{
    initCloseBtn()
})
</script>

<template>
    <Teleport to="body">
        <div class="prompt fixFill">
            <div class="background fixFill" @click="()=>{bgClickClose && emit('close')}"></div>
            <div class="panel">
                <slot></slot>
                <button v-if="closeBtn" class="closeBtn" @click="handleCloseBtnClick"
                    :class="closeBtnActive?'':'minor'">
                    {{ closeBtnText }}
                    <template v-if="closeBtnCountDown >= 0">
                        ({{ closeBtnCountDown }})
                    </template>
                </button>
            </div>
        </div>
    </Teleport>
</template>

<style scoped>
.prompt{
    z-index: 20000;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
}
.fixFill{
    position: fixed;
    inset: 0px;
}
.background{
    background-color: black;
    opacity: 0.2;
}
.panel{
    border-radius: 10px;
    box-shadow: 0 0 10px 0 black;
    background-color: white;
    padding: 10px 20px;
    margin: 20px;
    z-index: 20001;
    position: relative;
    max-height: 90vh;
    overflow-y: auto;
}
.closeBtn{
    display: block;
    margin: 10px auto 0px;
    transition: 0s;
}
</style>