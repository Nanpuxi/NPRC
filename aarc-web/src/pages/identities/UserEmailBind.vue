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
import { useApiStore } from '@/app/com/apiStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { guideInfo } from 'aarc-core/app/guideInfo';
import Notice from 'aarc-core/components/common/Notice.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SelfUpgradeEmailNotice from './SelfUpgradeEmailNotice.vue';
import { useIdentitiesRoutesJump } from './routes/routesJump';

const api = useApiStore()
const { showPop } = useUniqueComponentsStore()
const route = useRoute()
const router = useRouter()
const { passwordResetQAEditRoute } = useIdentitiesRoutesJump()

const isChange = computed<boolean>(() => route.query.isChange === '1')

const email = ref<string>("");
const code = ref<string>("");
const countdown = ref<number>(0);
let timer: ReturnType<typeof setInterval> | null = null;

const storageKey = 'aarc-emailCodeCountdown';

const emailValid = computed<boolean>(() => email.value.includes('@'));

function getRemainingFromStorage(): number {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return 0;
    const target = parseInt(raw, 10);
    if (isNaN(target)) return 0;
    const remaining = Math.ceil((target - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
}

function startCountdown(seconds: number) {
    countdown.value = seconds;
    const target = Date.now() + seconds * 1000;
    localStorage.setItem(storageKey, target.toString());
    timer = setInterval(() => {
        const remaining = getRemainingFromStorage();
        countdown.value = remaining;
        if (remaining <= 0) {
            clearInterval(timer!);
            timer = null;
            localStorage.removeItem(storageKey);
        }
    }, 1000);
}

const codeRequested = ref(false)

async function requestCode() {
    if (countdown.value > 0) return;
    if (!email.value) {
        showPop('请输入邮箱地址', 'warning');
        return;
    }
    if (!emailValid.value) {
        showPop('邮箱格式不正确', 'warning');
        return;
    }
    const res = await api.user.requestBindEmail(email.value)
    if (res) {
        showPop('已发送', 'success')
        startCountdown(60);
        codeRequested.value = true
    }
}

async function confirmBind() {
    if (!email.value) {
        showPop('请输入邮箱地址', 'warning');
        return;
    }
    if (!code.value) {
        showPop('请输入验证码', 'warning');
        return;
    }
    const res = await api.user.confirmBindEmail(code.value, email.value)
    if (res) {
        showPop('绑定成功', 'success')
        window.setTimeout(()=>{
            router.push(passwordResetQAEditRoute(true))
        }, 500)
    }
}

onMounted(() => {
    const remaining = getRemainingFromStorage();
    if (remaining > 0) {
        startCountdown(remaining);
    }
});

onUnmounted(() => {
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
});
</script>

<template>
    <div class="container">
        <h1>绑定邮箱</h1>
        <Notice v-if="isChange && false" :type="'warn'">
            如果已经绑定邮箱，获取验证码将导致解绑
        </Notice>
        <Notice :type="'success'" :title="'承诺'">
            本站会对邮箱严格保密且不会用来发送推广邮件<br/>
            绑定邮箱是为了恶意行为能被及时遏制，感谢理解
        </Notice>
        <SelfUpgradeEmailNotice/>
        <div class="form">
            <div class="row">
                <input v-model="email" type="email" placeholder="请输入邮箱地址" />
                <button
                    @click="requestCode"
                    class="code-btn"
                    :disabled="countdown > 0"
                >
                    {{ countdown > 0 ? `${countdown}秒后重试` : '获取验证码' }}
                </button>
            </div>
            <div class="row">
                <input
                    v-model="code"
                    type="text"
                    placeholder="请输入验证码"
                    :disabled="!emailValid"
                />
                <button @click="confirmBind" class="bind-btn">确认绑定</button>
            </div>
        </div>
        <Notice v-if="codeRequested" :type="'info'" :title="'提示'">
            如果确认邮箱正确但收不到邮件，请耐心等待一段时间。验证码不会过期，同一邮箱+验证码在数小时后仍能通过验证。
            <div v-if="guideInfo.findHelp">如果遇到问题：{{ guideInfo.findHelp }}</div>
        </Notice>
    </div>
</template>

<style scoped lang="scss">
.container {
    max-width: 400px;
    margin: 0 auto;
    padding: 0px;
}
h1 {
    text-align: center;
    margin-bottom: 20px;
}
.form {
    display: flex;
    flex-direction: column;
    gap: 16px;
    margin: 20px 0px;
}
.row {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 10px;
}
input {
    flex: 1;
    border: 1px solid #ddd;
    border-radius: 4px;
}
input:disabled {
    background-color: #e0e0e0;
    cursor: not-allowed;
}
.code-btn,
.bind-btn {
    cursor: pointer;
    white-space: nowrap;
}
.code-btn:disabled {
    cursor: not-allowed;
    opacity: 0.7;
}
</style>
