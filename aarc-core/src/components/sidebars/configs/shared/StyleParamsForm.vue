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
import { computed } from 'vue';
import {
    StyleParamDecl, StyleParamValue, StyleParamValues
} from 'aarc-core/models/cvs/recordCanvas/params';
import { StyleParamClaim, StyleParamRowNote } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';
import StyleParamControl from './StyleParamControl.vue';

/**
 * 样式参数表单（docs/diy-style-params/README.md §5.2/§5.3）：按声明（decls）生成
 * 控件，staStyle/tagStyle、全局（链编辑器弹窗）/单元级（点/标签编辑面板）共用。
 *
 * 语义：本层"未设置"的参数显示下一层决议值（fallbacks：全局表单=声明默认值，
 * 单元级表单=全局层决议值），用户一旦改动即在本层落值（emit set）；
 * 已设置的行出现"恢复"按钮（emit unset）回到跟随下一层。值的合法性钳制
 * （number 越界/string 超长/enum 白名单）由决议层兜底，控件层只做输入级约束。
 * 可选 warnings 按参数名给出行级警告（如点级表单的团内唯一参数"其他点已设置"）。
 */

const props = defineProps<{
    /** 要渲染的参数声明（调用方已按 scope 过滤） */
    decls: readonly StyleParamDecl[]
    /** 本层用户已设置的原始值（可缺省；只读，不直接改） */
    values?: StyleParamValues
    /** 下一层的决议值：本层未设置时的显示值 */
    fallbacks: StyleParamValues
    /** "恢复"按钮的语义文案（全局层='默认'，单元层='跟随全局'） */
    fallbackLabel: string
    /** 行首显示"默认：x"（样式画廊页参数面板用） */
    showDefaults?: boolean
    /** 行级警告文案（按参数名；如点级面板的团内唯一参数"其他点已设置过该项"） */
    warnings?: Record<string, string>
    /** 参数名旁标注团内语义徽标（staStyle 场景用；tagStyle 无团概念，不传） */
    clusterBadges?: boolean
    /** 行级来源样式与接管状态标注（按参数名，2026-12-08 diy/todo ③）：点/标签
     *  面板给出来源样式 + 运行时探针接管状态；线/组面板只给来源样式名（claim
     *  缺省则不显示接管徽标）。未接管（顺延/上级已接管）的行不隐藏仅置灰——
     *  参数恒参与合并，仍可能经链顺延生效 */
    rowNotes?: Record<string, StyleParamRowNote>
}>()
const emit = defineEmits<{
    (e: 'set', name: string, value: StyleParamValue): void
    (e: 'unset', name: string): void
}>()

function isSet(name: string): boolean {
    return props.values?.[name] !== undefined
}
/** 行显示值：本层已设值 ?? 下一层决议值 */
function shownValue(d: StyleParamDecl): StyleParamValue {
    return props.values?.[d.name] ?? props.fallbacks[d.name] ?? d.default
}
function set(name: string, value: StyleParamValue){
    emit('set', name, value)
}
// 点击面板外关闭（同 ColorsConfig 的机制）：根容器 click 关闭全部面板——面板内点击
// 被 panel-click-stop-propagation 拦截不会冒泡到这里；入口经 entry-respond-delay
// 延迟打开，先冒泡到这里关掉其他面板，1ms 后才打开自己。
// 控件本体在 StyleParamControl（自定义工具表单共用），经 ref 调其 closePanel()
const controls = new Map<string, { closePanel(): void }>()
function setControlRef(name: string, el: unknown){
    if(el)
        controls.set(name, el as { closePanel(): void })
    else
        controls.delete(name)
}
function closeAllColorPickers(){
    controls.forEach(c => c.closePanel())
}
/** "默认：x"的显示文本：boolean 转是/否，enum 取选项 label */
function defaultTextOf(d: StyleParamDecl): string {
    if (d.type === 'boolean')
        return d.default ? '是' : '否'
    if (d.type === 'enum')
        return d.options.find(o => o.value === d.default)?.label ?? String(d.default)
    return String(d.default)
}
/** 接管状态徽标文案（claim 缺省 = 不标注） */
const claimLabels: Record<StyleParamClaim, string> = {
    claiming: '接管中',
    defer: '未接管·顺延',
    blocked: '未接管·上级已接管',
    pending: '判定中',
    unavailable: '接管状态未知'
}
const rows = computed(() => props.decls.map(d => ({
    decl: d,
    label: d.label ?? d.name,
    set: isSet(d.name),
    shown: shownValue(d),
    defaultText: defaultTextOf(d),
    note: props.rowNotes?.[d.name]
})))
</script>

<template>
<div class="styleParamsForm" @click="closeAllColorPickers">
    <div v-for="row in rows" :key="row.decl.name" class="paramRow"
        :class="{ overridden: row.set, notClaiming: row.note?.claim === 'defer' || row.note?.claim === 'blocked' }">
        <div class="paramHead">
            <span class="paramLabel">{{ row.label }}</span>
            <button v-if="row.set" class="lite paramReset" @click="emit('unset', row.decl.name)">
                恢复{{ fallbackLabel }}
            </button>
        </div>
        <div v-if="row.note" class="paramMeta">
            <span class="paramSource">来源：{{ row.note.name }}</span>
            <span v-if="row.note.claim" class="claimBadge" :class="row.note.claim">
                {{ claimLabels[row.note.claim] }}
            </span>
        </div>
        <div v-if="clusterBadges || showDefaults" class="paramMeta">
            <span v-if="clusterBadges" class="clusterBadge" :class="{ variadic: row.decl.clusterUnique === false }">
                {{ row.decl.clusterUnique === false ? '团内可不同' : '团内唯一' }}
            </span>
            <span v-if="showDefaults" class="paramDefault">默认：{{ row.defaultText }}</span>
        </div>
        <div class="paramControl">
            <StyleParamControl :ref="el => setControlRef(row.decl.name, el)"
                :decl="row.decl" :model-value="row.shown"
                @update="set(row.decl.name, $event)"/>
        </div>
        <div v-if="row.decl.description" class="smallNote paramDesc">{{ row.decl.description }}</div>
        <div v-if="warnings?.[row.decl.name]" class="paramWarn">{{ warnings[row.decl.name] }}</div>
    </div>
    <div v-if="rows.length === 0" class="smallNote" style="text-align: center;">无可设置参数</div>
</div>
</template>

<style scoped lang="scss">
.styleParamsForm{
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
    &.overridden{
        background-color: #e8f0e8;
    }
    &.notClaiming{
        opacity: 0.6;
    }
    .paramHead{
        display: flex;
        align-items: center;
        gap: 6px;
        .paramLabel{
            font-size: 13px;
            color: #333;
            flex-grow: 1;
        }
        .paramReset{
            font-size: 11px;
        }
    }
    .paramMeta{
        display: flex;
        align-items: center;
        gap: 6px;
        .paramDefault{
            font-size: 11px;
            color: #999;
        }
        .paramSource{
            font-size: 11px;
            color: #999;
            flex-grow: 1;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .claimBadge{
            font-size: 10px;
            padding: 0 4px;
            border-radius: 4px;
            color: #fff;
            background-color: #999;
            flex-shrink: 0;
            &.claiming{
                background-color: #6a4;
            }
            &.pending{
                background-color: #ca3;
            }
        }
        .clusterBadge{
            font-size: 10px;
            padding: 0 4px;
            border-radius: 4px;
            color: #fff;
            background-color: #69c;
            &.variadic{
                background-color: #999;
            }
        }
    }
    .paramControl{
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .paramDesc{
        color: #888;
    }
    .paramWarn{
        font-size: 11px;
        color: #cc6600;
        line-height: 1.4;
    }
}
</style>
