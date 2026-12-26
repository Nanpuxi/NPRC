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
import { SliceKind, AnySlice } from 'aarc-core/models/save';
import type { Component } from 'vue';
import { getSliceIndices } from './sliceEditor';

const props = defineProps<{
    slice: AnySlice
    col: SliceKind
    editorComponent: Component
    panelClass: string
    resizingSliceId?: number
    flashingRowIdx?: number
}>()

const emit = defineEmits<{
    change: []
    resizeTop: []
    resizeBottom: []
    delete: []
    cancelResize: []
}>()

const indices = getSliceIndices(props.slice, props.col)
const isResizing = props.resizingSliceId === props.slice.id
const isFlashingTop = props.flashingRowIdx === indices?.fromIdx
</script>

<template>
  <div :class="['editor-panel', panelClass]">
    <component :is="editorComponent" :slice="slice" @change="emit('change')" />
    <div v-if="isResizing" class="resize-hint">
      <span>请选择新{{ isFlashingTop ? '上' : '下' }}点</span>
      <button @click="emit('cancelResize')">取消</button>
    </div>
    <div v-else class="editor-btns">
      <button @click="emit('resizeTop')">重设上点</button>
      <button @click="emit('resizeBottom')">重设下点</button>
      <button @click="emit('delete')" class="cancel">删除片段</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.editor-panel {
  padding: 8px;
  border-radius: 4px;
}

.editor-btns {
  display: flex;
  margin-top: 8px;

  button {
    flex: 1;
  }
}

.resize-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}

.editor-panel.time {
  background: #bbdefb;
  &:deep(.editorTitle) {
    color: #2196f3;
  }
}

.editor-panel.style {
  background: #c8e6c9;
  &:deep(.editorTitle) {
    color: #4caf50;
  }
}
</style>
