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
import { computed } from 'vue'
import { useCollabSessionStore } from 'aarc-core/models/collab/collabSessionStore'

// 协作断线/同步/房主离线蒙层（步骤四 4.6 + backend-plan.md §7.1 ③）：会话进行中但不可安全
// 编辑时盖住画布，阻止继续操作（补齐后 diff 基线变动、本地锁已被服务器释放，继续编辑意义不大）。
// SignalR 检测断连有延迟，蒙层出现前产生的编辑会落入会话层的未 ack 待发队列，不会丢失。
const emit = defineEmits<{ leave: [] }>()
const session = useCollabSessionStore()
const show = computed(() => session.isInSession && !session.canEdit)
const msg = computed(() => {
    if (session.ownerOffline)
        return '等待房主重新连接'
    if (session.state === 'syncing')
        return '正在同步协作内容…'
    if (session.connState === 'reconnecting')
        return '连接已断开，正在尝试重连…'
    return '连接已断开，协作已暂停'
})
</script>

<template>
<div v-if="show" class="collabOverlay">
    <div class="box">
        <div class="msg">{{ msg }}</div>
        <button class="minor" @click="emit('leave')">离开编辑器</button>
    </div>
</div>
</template>

<style scoped lang="scss">
.collabOverlay{
    position: fixed;
    left: 0; top: 0;
    width: 100vw; height: 100vh;
    background-color: rgba(255, 255, 255, 0.75);
    z-index: 400; // 低于聊天窗(499)，断线时聊天仍可用
    display: flex;
    justify-content: center;
    align-items: center;
    .box{
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        .msg{
            font-size: 20px;
            color: #666;
        }
    }
}
</style>
