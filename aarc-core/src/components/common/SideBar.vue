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
import { computed, CSSProperties, ref } from 'vue';

const coverStyle = ref<CSSProperties>();
const barStyle = ref<CSSProperties>();
const showing = ref<boolean>(false);
const props = defineProps<{
    width?:number,
    shrinkWay?:'v-if'|'v-show',
    enforceYScroll?:boolean,
    bodyNoPosition?:boolean
}>()
const width = props.width? props.width+'px' : '300px';
const foldedRight = '-'+width;
const onlyHideWhenShrink = computed<boolean>(()=>props.shrinkWay=='v-show')

barStyle.value = {
    width:width,
    right:foldedRight
}
const bodyStyle = computed<CSSProperties>(()=>{
    return{
        overflowY : props.enforceYScroll ? 'scroll' : 'auto',
        position: props.bodyNoPosition ? 'static' : undefined
    }
})

let movingTimer:number = 0
let folding:boolean = false
function extend(){
    if(showing.value && !folding)
        return
    folding = false
    window.clearTimeout(movingTimer)
    showing.value = true;
    coverStyle.value = {
        display:'block',
        opacity:0
    }
    barStyle.value = {
        right:'0px',
        width,
        boxShadow: '0px 0px 10px 0px black'
    }
    movingTimer = window.setTimeout(()=>{
        coverStyle.value={
            display:'block',
            opacity:0.3
        }
    },1)
    emit('extend');
}
function fold(){
    if(!showing.value || folding)
        return
    folding = true
    window.clearTimeout(movingTimer)
    coverStyle.value = {
        display:'block',
        opacity:0,
        pointerEvents:'none'
    }
    barStyle.value = {
        right: foldedRight,
        width,
        boxShadow:'none'
    }
    movingTimer = window.setTimeout(()=>{
        coverStyle.value = {}
        showing.value = false;
        folding = false
    },300)
    emit('fold');
}
defineExpose({extend,fold})
const emit = defineEmits<{
    (e:'extend'):void
    (e:'fold'):void
}>()
</script>

<template>
<div class="sidebarOuter">
    <div class="cover" :style="coverStyle" @click="fold"></div>
    <div class="sideBar" :style="barStyle">
        <div class="body" v-show="showing" :style="bodyStyle">
            <slot v-if="showing || onlyHideWhenShrink" ></slot>
        </div>
    </div>
</div>
</template>

<style scoped lang="scss">
@use '../../styles/safeArea.scss' as safe;

.body{
    padding: calc(10px + #{safe.$safe-top}) calc(10px + #{safe.$safe-right}) calc(10px + #{safe.$safe-bottom}) 10px;
    box-sizing: border-box;
    overflow-y: auto;
    height: 100vh;
    position: relative;
}
.sideBar{
    position: fixed;
    top:0px;
    bottom: 0px;
    display: flex;
    flex-direction: column;
    transition: 0.3s;
    background-color: white;
    box-shadow: none;
    z-index: 1002;
    button{
        margin-bottom: 10px;
    }
    &:deep(select){
        max-width: 190px;
        text-overflow: ellipsis;
    }
}
.cover{
    opacity: 0;
    background-color: black;
    position: fixed;
    top: 0px;bottom:0px;
    left: 0px;right:0px;
    display: none;
    transition: 0.3s;
    z-index: 1001;
}
</style>