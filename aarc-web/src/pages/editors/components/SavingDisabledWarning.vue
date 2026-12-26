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
import { useSavesRoutesJump } from '@/pages/saves/routes/routesJump';
import { useIdentitiesRoutesJump } from '@/pages/identities/routes/routesJump';
import { useSavingDisabledWarningStore } from './savingDisabledWarningStore';
import { storeToRefs } from 'pinia';

const store = useSavingDisabledWarningStore()
const { warning, hide, notLogin, editingUserId } = storeToRefs(store)
const { dismiss } = store
const { someonesSavesRoute } = useSavesRoutesJump()
const { loginRoute } = useIdentitiesRoutesJump()
</script>

<template>
    <div v-if="warning" class="statusDisplay saving-disabled-warning" :class="{'warning-hidden': hide}">
        {{ warning }}
        <RouterLink v-if="notLogin" :to="loginRoute(true)">去登录</RouterLink>
        <RouterLink v-else-if="editingUserId" :to="someonesSavesRoute(editingUserId)">看看TA的作品</RouterLink>
        <button @click="dismiss">知道了</button>
    </div>
</template>

<style scoped lang="scss">
.saving-disabled-warning{
    color:white;
    animation: colorBlink 1s ease-out infinite;
    white-space: pre-wrap;
    line-height: 22px;
    a {
        margin-left: 16px;
        color: white;
        text-decoration: underline;
    }
    button {
        display: block;
        background-color: white;
        margin: 6px auto 3px;
        padding: 3px 20px;
        color: red;
        font-weight: bold;
    }
    &.warning-hidden {
        transform: translateY(140%);
        background-color: red;
        animation: none;
    }
}
@keyframes colorBlink {
    0% {
        background-color: red;
    }
    100% {
        background-color: orange;
    }
}
</style>
