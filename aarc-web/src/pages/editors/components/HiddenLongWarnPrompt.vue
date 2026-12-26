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
import Prompt from 'aarc-core/components/common/Prompt.vue';

const emit = defineEmits<{
    (e:'ok'):void
}>()
</script>

<template>
<Prompt>
    <div class="hiddenLong">
        <div class="hiddenLongTitle">警告</div>
        <div>
            长时间离开前，应<b>保存</b>并<b>离开编辑器页面</b><br/>
            否则可能造成进度丢失（被浏览器清理）
        </div>
        <button @click="emit('ok')">我知道了</button>
    </div>
</Prompt>
</template>

<style scoped lang="scss">
.hiddenLong{
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 10px;
    color:#666;
    .hiddenLongTitle{
        color:black;
        font-size: 22px;
    }
    b{
        color:plum
    }
}
</style>