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
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';

const props = defineProps<{
    loading?: boolean,
    noMore?: boolean,
    noMoreText?: string
}>()

const emit = defineEmits<{
    reach: []
}>()

// 哨兵进入视口（含提前量）且空闲时 emit reach；
// 注意：父组件应在 reach 回调中同步把 loading 置 true，防止同一帧内重复触发
const sentinel = useTemplateRef('sentinel')
let observer: IntersectionObserver | undefined

onMounted(() => {
    observer = new IntersectionObserver((entries) => {
        if (!entries.some(e => e.isIntersecting))
            return
        if (props.loading || props.noMore)
            return
        emit('reach')
    }, { rootMargin: '300px' })
    if (sentinel.value)
        observer.observe(sentinel.value)
})

onBeforeUnmount(() => {
    observer?.disconnect()
})
</script>

<template>
    <div ref="sentinel" class="infinite-load">
        <span v-if="loading" class="loading-text">加载中...</span>
        <span v-else-if="noMore" class="no-more">
            <slot name="noMore">{{ noMoreText ?? '没有更多了' }}</slot>
        </span>
    </div>
</template>

<style scoped lang="scss">
.infinite-load {
    text-align: center;
    margin: 20px 0;
    min-height: 20px;
    color: #999;
    font-size: 14px;
}
</style>
