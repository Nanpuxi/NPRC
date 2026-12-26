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
import { GitInfo } from '@/utils/gitInfo/gitInfo';
import { getGitInfo } from '@/utils/gitInfo/gitInfoGet';
import { onMounted, ref, useTemplateRef } from 'vue';

const widgeturl = "https://gitee.com/au114514/aarc/widget_preview"
const scriptContainer = useTemplateRef("scriptContainer")
const gitWidget = useTemplateRef("gitWidget")
const gitInfo = ref<GitInfo>()

onMounted(()=>{
    getGitInfo().then((info)=>{
        gitInfo.value = info
    })

    if(!scriptContainer.value){
        return;
    }
    const script = document.createElement("script");
    scriptContainer.value.appendChild(script);
    script.src = widgeturl
    script.async = true;
    script.defer = true;

    let timer = setInterval(()=>{
        if(!gitWidget.value?.children.length){
            return;
        }
        clearInterval(timer);
        const anchors = gitWidget.value.getElementsByTagName("a");
        for(const a of anchors){
            a.setAttribute("target","_blank");
        }
    },100);
})
</script>

<template>
    <div v-if="gitInfo" class="gitInfo">
        <div>提交ID：{{ gitInfo.commitId }}</div>
        <div>构建于：{{ gitInfo.builtAt }}</div>
    </div>
    <div ref="scriptContainer"></div>
    <div ref="gitWidget" id="osc-gitee-widget-tag"></div>
    <div class="smallNote" style="text-align: center; margin-top: 8px;">
        github/gitee中的代码提交不代表实际运营情况，发布可能存在延迟。
    </div>
</template>

<style>
    .osc_pro_color {color: #4183c4 !important;}
    .osc_panel_color {background-color: #ffffff !important;}
    .osc_background_color {background-color: #ffffff !important;}
    .osc_border_color {border-color: #e3e9ed !important;}
    .osc_desc_color {color: #666666 !important;}
    .osc_link_color * {color: #9b9b9b !important;}
</style>

<style lang="scss" scoped>
.gitInfo{
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 10px;
    margin: 15px 0px 10px;
    &>div{
        font-size: 14px;
        color: #666;
        background-color: #eee;
        padding: 5px 10px;
        border-radius: 6px;
    }
}
</style>