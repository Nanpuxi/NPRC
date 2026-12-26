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
import Pop from './components/common/Pop.vue';
import Wait from './components/common/Wait.vue';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { useTemplateRef } from 'vue';

const uniq = useUniqueComponentsStore()
const pop = useTemplateRef('pop')
const wait = useTemplateRef('wait')
uniq.initCallbacks({
    popCallback: (msg, type) => pop.value?.show(msg, type),
    waitCallback: (reason, value) => wait.value?.setShowing(reason, value)
})
</script>

<template>
<RouterView />
<Pop ref="pop"></Pop>
<Wait ref="wait"></Wait>
</template>

<style scoped lang="scss">
:global(html, body, #app) {
    width: 100%;
    min-width: 0;
    height: 100%;
    margin: 0;
}
</style>