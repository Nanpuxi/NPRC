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
import { TimeSlice } from 'aarc-core/models/save';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { usePreventLeavingUnsavedStore } from 'aarc-core/utils/eventUtils/preventLeavingUnsaved';
import { fromYMD, toYMD } from 'aarc-core/utils/timeUtils/timeStr';
import { ref, watch } from 'vue';

const props = defineProps<{
    slice: TimeSlice
}>()

const emit = defineEmits<{
    (e: 'change'): void
}>()

const saveStore = useSaveStore()
const { preventLeaving } = usePreventLeavingUnsavedStore()

const translated = ref<{
    open?: string
}>({})

function syncFrom() {
    const t = props.slice.time
    translated.value = {
        open: toYMD(t?.open)
    }
}

function syncTo() {
    preventLeaving()
    const openTime = fromYMD(translated.value?.open)
    if (!saveStore.save?.timeSlices) return
    const slice = saveStore.save.timeSlices.find(s => s.id === props.slice.id)
    if (slice) {
        slice.time = {
            ...props.slice.time,
            open: openTime
        }
    }
}

watch(() => props.slice, () => {
    syncFrom()
}, { immediate: true })

function blur() {
    syncTo()
    emit('change')
}
</script>

<template>
<div class="editor">
    <div class="editorTitle">编辑时间片段</div>
    <table class="fullWidth"><tbody>
        <tr>
            <td>建成</td>
            <td>
                <input v-model.lazy="translated.open" placeholder="YYYY-MM-DD" @blur="blur"/>
            </td>
        </tr>
    </tbody></table>
    <div class="smallNote" style="margin-top: 4px;">
        可填写：2015 / 2015-3 / 2015-3-15
    </div>
    <div class="smallNote" style="margin-top: 4px;">
        抱歉：当前未开通站点颜色可能显示异常
    </div>
</div>
</template>

<style scoped lang="scss">
.editor{
    padding: 8px;
    border-radius: 4px;
    margin-top: 4px;
    .editorTitle{
        text-align: center;
        font-size: 14px;
        margin-bottom: 6px;
    }
    input{
        display: block;
        padding: 4px;
        width: 120px;
    }
    td{
        white-space: nowrap;
    }
}
</style>
