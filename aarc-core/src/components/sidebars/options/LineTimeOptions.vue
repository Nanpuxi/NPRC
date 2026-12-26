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
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import SideBar from 'aarc-core/components/common/SideBar.vue';
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher';
import { Line } from 'aarc-core/models/save';
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore';
import { usePreventLeavingUnsavedStore } from 'aarc-core/utils/eventUtils/preventLeavingUnsaved';
import { fromYMD, toYMD } from 'aarc-core/utils/timeUtils/timeStr';
import { storeToRefs } from 'pinia';
import { ref, useTemplateRef, watch } from 'vue';

const sidebar = useTemplateRef('sidebar')
const { timeConfig, timeMoment } = storeToRefs(useRenderOptionsStore())
const mainCvsDispatcher = useMainCvsDispatcher()
const { preventLeaving } = usePreventLeavingUnsavedStore()
const { showPop } = useUniqueComponentsStore()
const props = defineProps<{
    line: Line
}>()
defineExpose({
    open: ()=>{sidebar.value?.extend()}, 
    fold: ()=>{sidebar.value?.fold()}
})

const translated = ref<{
    open?: string
}>()

function syncFrom(){
    props.line.time ??= {}
    const t = props.line.time
    translated.value = {
        open: toYMD(t.open)
    }
}
function syncTo(prop: 'open'){
    preventLeaving()
    props.line.time ??= {}
    const t = props.line.time
    if(prop == 'open')
        t.open = fromYMD(translated.value?.open, x=>showPop(x, 'failed'))
}

watch(()=>props.line.time, ()=>{
    if(timeConfig.value.enabledPreview && typeof timeMoment.value == 'number'){
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }
}, {deep: true})

watch(()=>props.line, ()=>{
    syncFrom()
}, {
    immediate: true
})
</script>

<template>
<SideBar ref="sidebar">
<h1>时间轴（乞丐版）</h1>
<table v-if="translated"><tbody>
    <tr>
        <td>规划</td>
        <td><input disabled value="后续添加"/></td>
    </tr>
    <tr>
        <td>开工</td>
        <td><input disabled value="后续添加"/></td>
    </tr>
    <tr>
        <th>建成</th>
        <td>
            <input v-model.lazy="translated.open" placeholder="YYYY-MM-DD" @blur="syncTo('open')"/>
        </td>
    </tr>
    <tr>
        <td>停运</td>
        <td><input disabled value="后续添加" style="opacity: 0;"/></td>
    </tr>
    <tr>
        <td>废弃</td>
        <td><input disabled value="后续添加"/></td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote" style="text-align: left;">
            时间可填写：2015（仅年份）<br/>
            或：2015-3（年-月）<br/>
            或：2015-3-15（年-月-日）
        </td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote">
            此处是线路整体的默认时间设置，如果需要设置某段的时间，请创建时间线路片段
        </td>
    </tr>
</tbody></table>
</SideBar>
</template>

<style lang="scss" scoped>

</style>