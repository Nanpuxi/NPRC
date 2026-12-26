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
import { useBrowserInfoStore } from 'aarc-core/app/globalStores/browserInfo';
import { useOneTimeNoticeStore } from '@/app/localConfig/oneTimeNotice';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

const browser = useBrowserInfoStore()
const { dontUseWeirdBrowserShown } = storeToRefs(useOneTimeNoticeStore())
const show = computed<boolean>(()=>{
    let isWeirdBrowser = browser.isBaiduApp || browser.isQQBuiltIn || browser.isWxBuiltIn
    return !dontUseWeirdBrowserShown.value && isWeirdBrowser
})
const browserName = computed<string>(()=>{
    if(browser.isBaiduApp) return '百度APP'
    if(browser.isQQBuiltIn) return 'QQ'
    if(browser.isWxBuiltIn) return '微信'
        return '当前浏览器'
})
</script>

<template>
<Prompt v-if="show" :close-btn="true" :close-btn-delay="5" @close="dontUseWeirdBrowserShown=true">
    本应用在<b class="wrong">{{ browserName }}</b>中可能无法正常工作<br/>
    建议复制链接到<b class="right">Chrome</b>或<b class="right">Edge</b>浏览器打开本应用，以获得最佳体验
</Prompt>
</template>

<style lang="scss" scoped>
b{
    margin: 0px 2px;
}
.wrong{
    color: red;
}
.right{
    color: green;
}
</style>