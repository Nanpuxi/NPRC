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
import { computed, ref, watch } from 'vue';
import { StyleParamValue, StyleParamValues } from 'aarc-core/models/cvs/recordCanvas/params';
import { StyleParamRowNote } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';
import { StaStyleParamDeclRow } from 'aarc-core/models/cvs/staStyle/cascadeDescribe';
import { TagStyleParamDeclRow } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe';
import { debounce } from 'aarc-core/utils/lang/debounce';
import { rerenderForParamPreview } from 'aarc-core/models/cvs/sandboxParamPreview';
import StyleParamsForm from './StyleParamsForm.vue';
import Prompt from 'aarc-core/components/common/Prompt.vue';

/**
 * 线/组级样式参数编辑器（2026-11-10，leveled-chains.md §9.4 UI 落地；
 * 2026-11-13 改为 Prompt 弹窗模式，与全局设置的"参数"弹窗一致；
 * 2026-11-29 泛化：field prop 支持 tagStyleParams——标签样式级联（线路/线路组级
 * 标签参数）与车站样式共用本组件）：LineOptions/LineGroupConfig 及标签样式
 * 两处接入共用。声明并集与 fallback 由调用方经 cascadeDescribe 的纯函数算好
 * 传入；本组件只管入口按钮与弹窗内的写回（target[field] 原地改值——参数不走
 * 级联 memo，经沙箱 stamp / 外层签名自动失效，与点级/标签级参数同一模式），
 * 空记录剪回 undefined
 */

const props = defineProps<{
    /** 线/线路组对象（读写其 staStyleParams/tagStyleParams 字段，由 field 指定） */
    target: { staStyleParams?: StyleParamValues, tagStyleParams?: StyleParamValues }
    /** 参数字段名（缺省 staStyleParams；标签样式传 'tagStyleParams'） */
    field?: 'staStyleParams' | 'tagStyleParams'
    /** 声明并集（cascadeDescribe 的 staStyleLeveledParamDecls/tagStyleLeveledParamDecls 产物） */
    rows: (StaStyleParamDeclRow | TagStyleParamDeclRow)[]
    /** 下一层决议值（cascadeDescribe 的 staStyleParamFallbacksOf/tagStyleParamFallbacksOf 产物） */
    fallbacks: StyleParamValues
    /** "恢复"按钮文案（线级='跟随上级'，组级='跟随全局'） */
    fallbackLabel: string
    /** 弹窗标题中的生效范围描述（'本线路' / '本线路组'） */
    levelLabel: string
    /** 行级来源样式标注（按参数名，2026-12-08 diy/todo ③）：线/组面板无单一
     *  单元实例可探针，v1 只标注来源样式名、不标注接管状态（接管逐单元运行时
     *  判定，见各点/标签的设置面板） */
    rowNotes?: Record<string, StyleParamRowNote>
}>()

const field = computed(() => props.field ?? 'staStyleParams')
const params = computed<StyleParamValues | undefined>({
    get: () => props.target[field.value],
    set: (v) => { props.target[field.value] = v }
})
const decls = computed(() => props.rows.map(r => r.decl))
const setCount = computed(() =>
    props.rows.filter(r => params.value?.[r.decl.name] !== undefined).length)
//参数编辑弹窗；换编辑对象时关闭（避免编辑到已切换的对象）
const promptShow = ref(false)
watch(() => props.target, () => { promptShow.value = false })

/** 参数改值重绘：滑块拖动事件密集，防抖（同点级参数/地毯配置模式）；
 *  rerenderForParamPreview 在整帧渲染后等沙箱录制排空补一帧——激活在位时
 *  到达触发的渲染被门控挂起，不补帧则预览停在旧参数外观（2026-12-09） */
const rerenderDebounced = debounce(rerenderForParamPreview, 500)
function setParam(name: string, v: StyleParamValue) {
    ;(params.value ??= {})[name] = v
    rerenderDebounced()
}
function unsetParam(name: string) {
    const p = params.value
    if(!p)
        return
    delete p[name]
    if(Object.keys(p).length === 0)
        params.value = undefined
    rerenderDebounced()
}
function resetParams() {
    params.value = undefined
    rerenderDebounced()
}
</script>

<template>
<div class="unitParams">
    <div class="paramsToggle">
        <button class="lite confirm" @click="promptShow = true">样式参数</button>
        <span v-if="setCount > 0" class="smallNote">已设置 {{ setCount }} 项</span>
    </div>
    <Prompt v-if="promptShow" :bg-click-close="true" @close="promptShow = false">
        <div class="unitParamsModal">
            <div class="unitParamsModalTitle">样式参数（对{{ levelLabel }}生效）</div>
            <StyleParamsForm
                :decls="decls"
                :values="params"
                :fallbacks="fallbacks"
                :fallback-label="fallbackLabel"
                :row-notes="rowNotes"
                cluster-badges
                @set="setParam"
                @unset="unsetParam" />
            <div class="smallNote" style="text-align: center;">
                按参数名作用于当前认领样式；对本层未认领的样式参数设置后不生效<br/>
                各行"来源"标注参数由哪个样式声明；接管状态逐单元判定，见各点/标签的设置面板
            </div>
            <div class="unitParamsOps">
                <button class="lite" @click="resetParams">全部恢复默认</button>
                <button class="ok" @click="promptShow = false">完成</button>
            </div>
        </div>
    </Prompt>
</div>
</template>

<style scoped lang="scss">
.unitParams{
    display: flex;
    flex-direction: column;
    gap: 6px;
    .paramsToggle{
        display: flex;
        align-items: baseline;
        justify-content: center;
        gap: 8px;
        .lite{
            text-decoration: underline;
        }
    }
}
.unitParamsModal{
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 70vw;
    max-width: 560px;
    .unitParamsModalTitle{
        font-weight: bold;
        font-size: 14px;
        text-align: center;
    }
    .unitParamsOps{
        display: flex;
        justify-content: center;
        gap: 6px;
    }
}
</style>
