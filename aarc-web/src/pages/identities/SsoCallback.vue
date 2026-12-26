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
import { useRoute, useRouter } from 'vue-router';
import { useApiStore } from '@/app/com/apiStore';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';

const route = useRoute()
const router = useRouter()
const api = useApiStore()
const userInfoStore = useUserInfoStore()
const { showPop } = useUniqueComponentsStore()

const success = ref<boolean>(false)
const errmsg = ref<string>()
const processing = ref<boolean>(true)

onMounted(async () => {
    success.value = route.query.success === '1'
    errmsg.value = route.query.errmsg ? decodeURIComponent(route.query.errmsg as string) : undefined

    if (!success.value) {
        processing.value = false
        return
    }

    const loaded = api.setJwtTokenFromCookie('token')
    if (!loaded) {
        success.value = false
        errmsg.value = '登录成功但未找到令牌，请重试'
        processing.value = false
        return
    }

    userInfoStore.clearCache()
    await userInfoStore.getIdentityInfo(true)
    showPop('登录成功', 'success')
    processing.value = false
    router.push('/')
})
</script>

<template>
    <div class="ssoCallback">
        <h1>SSO 登录</h1>
        <div v-if="processing">正在处理登录结果，请稍候...</div>
        <div v-else-if="success" class="success">登录成功，正在跳转…</div>
        <div v-else class="failed">
            <div>登录失败</div>
            <div v-if="errmsg" class="errmsg">{{ errmsg }}</div>
            <button @click="router.push('/Login')">返回登录页</button>
        </div>
    </div>
</template>

<style scoped lang="scss">
.ssoCallback{
    text-align: center;
    padding: 20px;
}
.success{
    color: olivedrab;
}
.failed{
    color: red;
}
.errmsg{
    margin: 10px 0;
    font-size: 14px;
    color: #666;
}
</style>
