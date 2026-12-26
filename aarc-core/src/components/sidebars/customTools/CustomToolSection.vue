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
import { computed, ref } from 'vue';
import ConfigSection from '../configs/shared/ConfigSection.vue';
import ToolUiForm from './ToolUiForm.vue';
import { useCustomToolStore } from 'aarc-core/models/stores/customToolStore';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { useImageExport } from '../export/composables/useImageExport';
import { ToolFileEntry } from 'aarc-core/models/customTool/types';

/**
 * 单个自定义工具的折叠区域（docs/diy-custom-tool/README.md §7）：标题 = 工具展示名
 * + 状态徽标；展开体 = 声明生成的操作表单 + 产出文件列表（预览/下载）+ 错误展示。
 * action 经 store.runAction（saveOps 应用唯一入口），结果以 pop 反馈。
 */

const props = defineProps<{
    toolKey: string
}>()

const toolStore = useCustomToolStore()
const envStore = useEnvStore()
const { showPop } = useUniqueComponentsStore()
const { triggerDownload } = useImageExport()

const tool = computed(() => toolStore.getLoaded(props.toolKey))
const status = computed(() => toolStore.statuses.find(s => s.key === props.toolKey))
const title = computed(() => {
    const n = tool.value?.displayName ?? status.value?.key ?? '自定义工具'
    if(status.value?.state === 'loading')
        return `${n}（加载中…）`
    if(status.value?.state === 'errored')
        return `${n}（错误）`
    return n
})

/** 操作值变化：绘制工具据此重录（缓存键含 values），触发一次非编辑重绘进入请求循环 */
function onChanged() {
    envStore.rerenderNonEditing()
}

const running = ref(false)
async function onAction(name: string) {
    if(running.value)
        return
    running.value = true
    try {
        const r = await toolStore.runAction(props.toolKey, name)
        if(r.error)
            showPop(r.error, 'failed')
        else {
            const parts: string[] = []
            if(r.applied !== undefined)
                parts.push(`已应用 ${r.applied} 项修改`)
            if(r.files)
                parts.push(`产出 ${r.files} 个文件`)
            showPop(parts.length > 0 ? parts.join('，') : '操作完成', 'success')
        }
    }
    finally {
        running.value = false
    }
}

async function downloadFile(f: ToolFileEntry) {
    if(f.type === 'image' && f.dataUrl){
        const blob = await (await fetch(f.dataUrl)).blob()
        await triggerDownload(blob, f.name)
    }
    else if(f.type === 'text' && f.content !== undefined){
        await triggerDownload(new Blob([f.content], { type: 'text/plain;charset=utf-8' }), f.name)
    }
}
function textPreview(f: ToolFileEntry): string {
    const c = f.content ?? ''
    return c.length > 120 ? c.slice(0, 120) + '…' : c
}
</script>

<template>
<ConfigSection :title="title">
    <div v-if="status?.state === 'errored'" class="toolError">
        工具加载/运行出错：{{ status.errorMessage ?? '未知错误' }}
    </div>
    <template v-else-if="tool">
        <ToolUiForm :decls="tool.uiDecls" :values="toolStore.valuesOf(toolKey)"
            @changed="onChanged" @action="onAction"/>
        <div v-if="toolStore.filesOf(toolKey).length > 0" class="fileBlock">
            <div class="fileHead">
                <span>产出文件</span>
                <button class="lite" @click="toolStore.clearFiles(toolKey)">清空</button>
            </div>
            <div v-for="f in toolStore.filesOf(toolKey)" :key="f.name" class="fileRow">
                <img v-if="f.type === 'image'" :src="f.dataUrl" class="fileThumb"/>
                <span v-else class="fileTextPreview">{{ textPreview(f) }}</span>
                <span class="fileName" :title="f.name">{{ f.name }}</span>
                <button class="lite" @click="downloadFile(f)">下载</button>
            </div>
        </div>
    </template>
</ConfigSection>
</template>

<style scoped lang="scss">
.toolError{
    color: #c33;
    font-size: 13px;
    line-height: 1.5;
    padding: 6px;
}
.fileBlock{
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 4px;
    .fileHead{
        display: flex;
        align-items: center;
        font-size: 13px;
        color: #333;
        span{ flex-grow: 1; }
    }
    .fileRow{
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px;
        border-radius: 5px;
        background-color: #f2f2f2;
        .fileThumb{
            width: 32px;
            height: 32px;
            object-fit: contain;
            background: #fff;
            border-radius: 3px;
            flex-shrink: 0;
        }
        .fileTextPreview{
            font-size: 11px;
            color: #888;
            max-width: 9em;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            flex-shrink: 0;
        }
        .fileName{
            font-size: 12px;
            color: #333;
            flex-grow: 1;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }
}
</style>
