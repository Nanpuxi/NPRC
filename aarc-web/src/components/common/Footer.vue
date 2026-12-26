<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script lang="ts" setup>
const footerLinkLeft = import.meta.env.VITE_FooterLinkLeft
const footerLinkRight = import.meta.env.VITE_FooterLinkRight
</script>

<template>
    <div class="footer">
        <div v-html="footerLinkLeft"></div>
        <div v-html="footerLinkRight"></div>
    </div>
</template>

<style lang="scss" scoped>
.footer{
    height: 40px;
    padding-top: 20px;
    width: 100%;
    background-color: white;
    z-index: 100;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    &>div{
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
    }
    & :nth-child(1){
        justify-content: flex-start;
        flex-shrink: 0;
    }
    & :nth-child(2){
        justify-content: flex-end;
    }
}
</style>
<style lang="scss">
.footer {
    a{
        font-size: 14px;
        color: #aaa;
        text-decoration: none;
        &:hover {
            color: cornflowerblue;
            text-decoration: underline;
        }
    }
}
</style>