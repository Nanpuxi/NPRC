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
import { useApiStore } from '@/app/com/apiStore'
import { SaveCommentType, type SaveCommentDto } from '@/app/com/apiGenerated'
import { useUserInfoStore } from '@/app/globalStores/userInfo'
import { computed, ref, watch } from 'vue'
import Prompt from 'aarc-core/components/common/Prompt.vue'

const props = defineProps<{
    saveId: number
    isOwner?: boolean
}>()

const emit = defineEmits<{
    (e: 'close'): void
}>()

const api = useApiStore()
const userInfoStore = useUserInfoStore()
const comments = ref<SaveCommentDto[]>([])
const loading = ref(false)
const hasMore = ref(true)
const skip = ref(0)
const take = 20

const content = ref('')
const commentType = ref<SaveCommentType>(SaveCommentType.Rule)
const typeOptions = computed(() => {
    const opts = []
    if (props.isOwner) {
        opts.push({ label: '规则', value: SaveCommentType.Rule })
    }
    if (userInfoStore.isAdmin) {
        opts.push({ label: '警告', value: SaveCommentType.Warn })
    }
    return opts
})

const canSendAny = computed(() => typeOptions.value.length > 0)

watch(typeOptions, (opts) => {
    if (opts.length > 0 && !opts.find(o => o.value === commentType.value)) {
        commentType.value = opts[0].value
    }
}, { immediate: true })

async function loadComments(reset = false) {
    if (loading.value) return
    loading.value = true
    if (reset) {
        skip.value = 0
        comments.value = []
        hasMore.value = true
    }
    const res = await api.saveComment.get(props.saveId, skip.value, take)
    if (res) {
        if (res.length < take) {
            hasMore.value = false
        }
        comments.value.push(...res)
        skip.value += res.length
    }
    loading.value = false
}

async function submitComment() {
    const text = content.value.trim()
    if (!text) return
    const res = await api.saveComment.add(props.saveId, text, commentType.value)
    if (res) {
        content.value = ''
        await loadComments(true)
    }
}

async function deprecateComment(id: number) {
    if (!window.confirm('确定要标记此留言为已废弃吗？')) return
    const res = await api.saveComment.setDeprecated(id)
    if (res) {
        await loadComments(true)
    }
}

const canSubmit = computed(() => content.value.trim().length > 0)
const helpShow = ref(false)

loadComments(true)
</script>

<template>
    <Prompt bg-click-close close-btn @close="emit('close')">
        <button class="lite helpBtn" @click="helpShow = true">使用帮助</button>
        <h2>存档留言</h2>
        <div class="commentList">
            <div class="list">
                <div v-for="c in comments" :key="c.id" class="item" :class="{
                    rule: c.type === SaveCommentType.Rule,
                    warn: c.type === SaveCommentType.Warn,
                    deprecated: c.deprecated
                }">
                    <div class="meta">
                        <span class="author">{{ c.authorUserName || '未知用户' }}</span>
                        <span class="time">{{ c.created }}</span>
                        <span v-if="c.type === SaveCommentType.Rule" class="tag ruleTag">规则</span>
                        <span v-if="c.type === SaveCommentType.Warn" class="tag warnTag">警告</span>
                        <span v-if="!c.deprecated && c.ownerUserId === userInfoStore.userInfo.id" class="deprecateBtn" @click="deprecateComment(c.id!)">×</span>
                    </div>
                    <div class="content">
                        <s v-if="c.deprecated">{{ c.content }}</s>
                        <template v-else>{{ c.content }}</template>
                    </div>
                </div>
                <div v-if="comments.length === 0 && !loading" class="empty">暂无留言</div>
                <div v-if="loading" class="loading">加载中...</div>
            </div>
            <div v-if="hasMore && !loading" class="loadMore">
                <button class="minor" @click="loadComments()">加载更多</button>
            </div>
            <div v-if="canSendAny" class="controls">
                <select v-model="commentType">
                    <option v-for="opt in typeOptions" :key="opt.value" :value="opt.value">
                        {{ opt.label }}
                    </option>
                </select>
                <textarea v-model="content" rows="3" placeholder="输入留言内容..."></textarea>
                <button :disabled="!canSubmit" @click="submitComment" class="ok">发送</button>
            </div>
        </div>
    </Prompt>
    <Prompt v-if="helpShow" bg-click-close close-btn @close="helpShow = false">
        <h2>使用帮助</h2>
        <p class="helpText">作为存档所有者，你可以在此创建本存档的协作规则，其他协作者进入时必然会看到你创建的规则。如果有不遵守者，你可以向管理员举报。</p>
    </Prompt>
</template>

<style scoped>
.commentList {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 260px;
}
.list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 220px;
    overflow-y: auto;
}
.item {
    padding: 8px 12px;
    border-radius: 6px;
    background-color: #f5f5f5;
}
.item.rule {
    background-color: #e8f4fd;
    border-left: 3px solid #1890ff;
}
.item.warn {
    background-color: #fff2f0;
    border-left: 3px solid #ff4d4f;
}
.meta {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: #666;
    margin-bottom: 4px;
}
.author {
    font-weight: bold;
    color: #333;
}
.tag {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 4px;
}
.ruleTag {
    background-color: #1890ff;
    color: white;
}
.warnTag {
    background-color: #ff4d4f;
    color: white;
}
.item.deprecated {
    filter: saturate(0.5);
}
.deprecateBtn {
    margin-left: auto;
    cursor: pointer;
    color: #999;
    font-size: 14px;
    line-height: 1;
    padding: 2px 4px;
    border-radius: 4px;
}
.deprecateBtn:hover {
    color: #ff4d4f;
    background-color: #f5f5f5;
}
.empty,
.loading {
    text-align: center;
    color: #999;
    padding: 20px;
}
.loadMore {
    text-align: center;
}
.controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid #ddd;
    align-items: center;
}
.controls select {
    width: 120px;
    padding: 4px 8px;
    border-radius: 4px;
    border: 1px solid #ccc;
}
.controls textarea {
    resize: vertical;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid #ccc;
    font-size: 14px;
    width: 100%;
    max-width: 300px;
}
.controls button {
    padding-left: 20px;
    padding-right: 20px;
}
h2 {
    text-align: center;
    margin-bottom: 10px;
}
.helpBtn {
    position: absolute;
    top: 10px;
    right: 10px;
    font-size: 12px;
    padding: 2px 8px;
}
.helpText {
    font-size: 14px;
    line-height: 1.6;
    color: #333;
    max-width: 280px;
    text-indent: 2em;
}
</style>
