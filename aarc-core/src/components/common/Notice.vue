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
import { onMounted, ref } from 'vue';

const props = defineProps<{
    type:"info"|"warn"|"danger"|"success",
    title?:string,
    maxWidth?:string
}>();
const title = ref<string>();
onMounted(()=>{
    if(!props.title){
        if(props.type=='info'){
            title.value = "⚠ 注意"
        }else if(props.type=='warn'){
            title.value = "⚠ 注意"
        }else if(props.type=='danger'){
            title.value = "⚠ 警告"
        }
    }else{
        title.value = props.title;
    }
})
</script>

<template>
    <div class="noticeOuter">
        <div class="notice" :class="props.type" :style="{maxWidth:maxWidth}">
            <div class="noticeTitle">{{ title }}</div>
            <slot></slot>
        </div>
    </div>
</template>

<style scoped>
.noticeTitle{
    font-size: 20px;
    padding-bottom: 3px;
    margin-bottom: 3px;
}
.notice.danger{
    background-color: red;
    color:white
}
.notice.warn{
    background-color: orange;
    color:white
}
.notice.info{
    background-color: #666;
    color:white
}
.notice.success{
    background-color: green;
    color:white
}
.notice{
    border-radius: 5px;
    padding: 10px;
    font-size: 14px;
    margin: 5px;
    white-space: wrap;
    text-align: left;
}
.noticeOuter{
    display: flex;
    justify-content: center;
}
</style>