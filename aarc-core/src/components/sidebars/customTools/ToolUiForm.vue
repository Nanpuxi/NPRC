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
import {
    ToolUiDecl, ToolUiListDecl, ToolListValue, ToolValues
} from 'aarc-core/models/cvs/recordCanvas/toolUi';
import { StyleParamDecl, StyleParamValue, StyleParamValues } from 'aarc-core/models/cvs/recordCanvas/params';
import StyleParamControl from '../configs/shared/StyleParamControl.vue';

/**
 * 自定义工具的操作表单（docs/diy-custom-tool/README.md §5.1/§7）：按脚本声明生成
 * 三类控件——param 行（复用 StyleParamControl）、结构化列表（添加/删除/上移/下移，
 * 元素内字段控件同 param）、action 按钮。值直接写入宿主传入的 values（响应式），
 * 每次改动 emit changed（宿主触发非编辑重绘，绘制工具据此重录）。
 */

const props = defineProps<{
    decls: readonly ToolUiDecl[]
    values: ToolValues
}>()
const emit = defineEmits<{
    (e: 'changed'): void
    (e: 'action', name: string): void
}>()

// ===== param 行 =====
function scalarOf(name: string): StyleParamValue {
    const v = props.values[name]
    return (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') ? v : ''
}
function setScalar(name: string, v: StyleParamValue) {
    props.values[name] = v
    emit('changed')
}

// ===== 结构化列表 =====
function listOf(decl: ToolUiListDecl): ToolListValue {
    const v = props.values[decl.name]
    if(!Array.isArray(v)){
        const arr: ToolListValue = []
        props.values[decl.name] = arr
        return arr
    }
    return v as ToolListValue
}
function defaultElement(fields: readonly StyleParamDecl[]): StyleParamValues {
    const el: StyleParamValues = {}
    for(const f of fields)
        el[f.name] = f.default
    return el
}
function addElement(decl: ToolUiListDecl) {
    const arr = listOf(decl)
    if(arr.length >= (decl.max ?? 64))
        return
    arr.push(defaultElement(decl.fields))
    emit('changed')
}
function isDefaultElement(decl: ToolUiListDecl, el: StyleParamValues): boolean {
    return decl.fields.every(f => el[f.name] === f.default)
}
function removeElement(decl: ToolUiListDecl, idx: number) {
    const arr = listOf(decl)
    if(arr.length <= (decl.min ?? 0))
        return
    const el = arr[idx]
    if(el && !isDefaultElement(decl, el)
        && !window.confirm(`删除第 ${idx + 1} 项？该操作不可撤销。`))
        return
    arr.splice(idx, 1)
    emit('changed')
}
function moveElement(decl: ToolUiListDecl, idx: number, delta: -1 | 1) {
    const arr = listOf(decl)
    const to = idx + delta
    if(to < 0 || to >= arr.length)
        return
    const t = arr[idx]
    arr[idx] = arr[to]
    arr[to] = t
    emit('changed')
}
function titleOf(decl: ToolUiListDecl, el: StyleParamValues, idx: number): string {
    if(decl.titleField){
        const v = el[decl.titleField]
        if(typeof v === 'string' && v)
            return v
        if(typeof v === 'number')
            return String(v)
    }
    return `#${idx + 1}`
}
function setField(el: StyleParamValues, name: string, v: StyleParamValue) {
    el[name] = v
    emit('changed')
}

// ===== action 按钮 =====
function clickAction(name: string, confirm?: string) {
    if(confirm && !window.confirm(confirm))
        return
    emit('action', name)
}
</script>

<template>
<div class="toolUiForm">
    <template v-for="decl in decls" :key="decl.name">
        <div v-if="decl.kind === 'param'" class="paramRow">
            <div class="paramHead">
                <span class="paramLabel">{{ decl.label ?? decl.name }}</span>
            </div>
            <StyleParamControl :decl="decl" :model-value="scalarOf(decl.name)"
                @update="setScalar(decl.name, $event)"/>
            <div v-if="decl.description" class="smallNote paramDesc">{{ decl.description }}</div>
        </div>
        <div v-else-if="decl.kind === 'list'" class="listBlock">
            <div class="listHead">
                <span class="paramLabel">{{ decl.label ?? decl.name }}</span>
                <span class="listCount">{{ listOf(decl).length }}/{{ decl.max ?? 64 }}</span>
                <button class="lite" :disabled="listOf(decl).length >= (decl.max ?? 64)"
                    @click="addElement(decl)">添加</button>
            </div>
            <div v-if="decl.description" class="smallNote paramDesc">{{ decl.description }}</div>
            <div v-for="(el, idx) in listOf(decl)" :key="idx" class="listElement">
                <div class="elementHead">
                    <span class="elementTitle">{{ titleOf(decl, el, idx) }}</span>
                    <button class="lite" :disabled="idx <= 0" @click="moveElement(decl, idx, -1)">↑</button>
                    <button class="lite" :disabled="idx >= listOf(decl).length - 1" @click="moveElement(decl, idx, 1)">↓</button>
                    <button class="lite" :disabled="listOf(decl).length <= (decl.min ?? 0)"
                        @click="removeElement(decl, idx)">删除</button>
                </div>
                <div v-for="f in decl.fields" :key="f.name" class="elementField">
                    <span class="fieldLabel">{{ f.label ?? f.name }}</span>
                    <StyleParamControl :decl="f" :model-value="el[f.name] ?? f.default"
                        @update="setField(el, f.name, $event)"/>
                </div>
            </div>
            <div v-if="listOf(decl).length === 0" class="smallNote" style="text-align:center;">
                （空列表，点击"添加"创建）</div>
        </div>
        <div v-else class="actionRow">
            <button @click="clickAction(decl.name, decl.confirm)">{{ decl.label ?? decl.name }}</button>
        </div>
    </template>
    <div v-if="decls.length === 0" class="smallNote" style="text-align:center;">
        此工具未声明操作界面</div>
</div>
</template>

<style scoped lang="scss">
.toolUiForm{
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.paramRow{
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 6px;
    border-radius: 6px;
    background-color: #f2f2f2;
    .paramHead{
        display: flex;
        align-items: center;
        gap: 6px;
        .paramLabel{
            font-size: 13px;
            color: #333;
            flex-grow: 1;
        }
    }
    .paramDesc{
        color: #888;
    }
}
.listBlock{
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 5px 6px;
    border-radius: 6px;
    background-color: #eef3f8;
    .listHead{
        display: flex;
        align-items: center;
        gap: 6px;
        .paramLabel{
            font-size: 13px;
            color: #333;
            flex-grow: 1;
        }
        .listCount{
            font-size: 11px;
            color: #999;
        }
    }
    .paramDesc{
        color: #888;
    }
    .listElement{
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 5px;
        border-radius: 5px;
        background-color: #fff;
        .elementHead{
            display: flex;
            align-items: center;
            gap: 4px;
            .elementTitle{
                font-size: 12px;
                color: #69c;
                flex-grow: 1;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
        }
        .elementField{
            display: flex;
            align-items: center;
            gap: 6px;
            .fieldLabel{
                font-size: 12px;
                color: #666;
                flex-shrink: 0;
                min-width: 3.5em;
            }
        }
    }
}
.actionRow{
    display: flex;
    justify-content: center;
    button{
        min-width: 8em;
    }
}
</style>
