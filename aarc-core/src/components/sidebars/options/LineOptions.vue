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
import SideBar from 'aarc-core/components/common/SideBar.vue';
import { Line, LineStyle, LineType, ControlPoint, ControlPointSta } from 'aarc-core/models/save';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { storeToRefs } from 'pinia';
import { computed, CSSProperties, onMounted, ref, useTemplateRef, watch } from 'vue';
import ColorPickerForLine from '../shared/ColorPickerForLine.vue';
import ColorPickerForTerrain from '../shared/ColorPickerForTerrain.vue';
import { AuColorPicker } from '@aurouscia/au-color-picker';
import { useLineStateStore } from 'aarc-core/models/stores/saveDerived/state/lineStateStore';
import { useLineSpanStore } from 'aarc-core/models/stores/saveDerived/slice/lineSpanStore';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { detectLineAttachEnd, attachesOfEnd, LINE_GRADIENT_AUTO_RANGE } from 'aarc-core/utils/lineUtils/lineGradient';
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { genLineNameShort } from 'aarc-core/utils/lineUtils/genLineNameShort';
import { staNumberOrderPtIds, assignStaNumbers } from 'aarc-core/utils/lineUtils/staNumber';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import StaStyleChainEditor from '../configs/shared/StaStyleChainEditor.vue';
import StaStyleCascadePreview from '../configs/shared/StaStyleCascadePreview.vue';
import StaStyleUnitParamsEditor from '../configs/shared/StaStyleUnitParamsEditor.vue';
import { describeStaStyleCascade, staStyleLeveledParamDecls, staStyleNameOf, staStyleParamFallbacksOf } from 'aarc-core/models/cvs/staStyle/cascadeDescribe';
import { defaultLineGroupOf } from 'aarc-core/models/cvs/staStyle/defaultGroup';
import TagStyleChainEditor from '../configs/shared/TagStyleChainEditor.vue';
import TagStyleCascadePreview from '../configs/shared/TagStyleCascadePreview.vue';
import { describeTagStyleCascade, tagStyleLeveledParamDecls, tagStyleNameOf, tagStyleParamFallbacksOf } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe';
import { nameOnlyRowNotes } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';


const envStore = useEnvStore()
const saveStore = useSaveStore()
const { showPop } = useUniqueComponentsStore()
const lineStateStore = useLineStateStore()
const lineSpanStore = useLineSpanStore()
const cs = useConfigStore()
const elc = useEditorLocalConfigStore()
const { save } = storeToRefs(saveStore)
const props = defineProps<{
    line:Line,
    lineTypeCalled:string,
    lineWidthRange:{
        min:number,
        max:number,
        step:number
    }
}>()
const selectableLineStyles = computed<LineStyle[]>(()=>{
    return save.value?.lineStyles?.map(x=>{
        const copy = {...x}
        if(!copy.name){
            copy.name = '未命名样式'
        }
        return copy
    }) || []
})

const lineStyleShadowedBySlices = computed(()=>
    lineSpanStore.isLineStyleFullyShadowedBySlices(props.line.id)
)

function isInSameFamily(line:Line){
    const p = props.line
    if(line.id===p.id)
        return true
    if(line.parent && line.parent===p.parent)
        return true
    if(line.id===p.parent || line.parent===p.id)
        return true
    return false
}
const lineZIndexSameLines = computed<{n:string,c:string}[]>(()=>{
    if(!props.line.zIndex)
        return []
    const sameLines = saveStore.save?.lines.filter(x=>{
        if(x.parent)
            return false
        if(isInSameFamily(x))
            return false
        if(x.zIndex!==props.line.zIndex)
            return false
        return true
    })
    return sameLines?.map(x=>{
        return {n:x.name||'未命名线路', c:lineStateStore.getLineActualColor(x)}
    }) ?? []
})

const myUsableLineGroups = computed(()=>{
    return save.value?.lineGroups?.filter(x=>x.lineType===props.line.type) || []
})

const selectableParent = computed<Line[]>(()=>{
    return save.value?.lines.filter(x=>{
        return x.type === LineType.common && !x.parent && x.id !== props.line.id
    }) ?? []
})
const selectedForParentAssignment = ref<number>()
function assignParent(){
    if(selectedForParentAssignment.value){
        const parentLine = saveStore.getLineById(selectedForParentAssignment.value)
        if(parentLine){
            props.line.parent = selectedForParentAssignment.value
            envStore.ensureChildrenOptionsSame(parentLine.id)
            saveStore.ensureLinesOrdered()
            envStore.rerender([], [])
        }
    }
}
const haveChildren = computed(()=>{
    return saveStore.save?.lines.some(x=>x.parent && x.parent == props.line.id) || false
})
const haveParent = computed(()=>!!props.line.parent)
//线路级车站样式链（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.2）：
//本线链编辑器 + 优先级输入 + 级联预览；支线不生效（跟随主线），只显示提示
const lineCascadePreview = computed(()=>
    describeStaStyleCascade({ kind: 'line', line: props.line }))
const mainLineName = computed(()=>{
    if(!props.line.parent)
        return ''
    return saveStore.getLineById(props.line.parent)?.name || '未命名线路'
})
function commitStaStylePriority(e: Event){
    const v = (e.target as HTMLInputElement).value
    const n = v === '' ? NaN : Number(v)
    props.line.staStylePriority = (typeof n === 'number' && !isNaN(n)) ? n : undefined
    envStore.rerender()
}
//线路级车站样式参数（2026-11-10，leveled-chains.md §9.4 UI 落地）：声明并集取
//本线链 → 所属组链 → 全局链（点级表单的"并集不做认领过滤"同口径）；
//fallback = 所属组 ?? 全局 ?? 声明默认（线级值在决议中压过组/全局）
const myLineGroup = computed(()=>
    props.line.group === undefined
        ? defaultLineGroupOf(cs.config.lineGroupDefault)
        : saveStore.save?.lineGroups?.find(g => g.id === props.line.group))
const lineStaParamRows = computed(()=>{
    if(props.line.type !== LineType.common || haveParent.value)
        return []
    return staStyleLeveledParamDecls(
        [props.line.staStyleChain, myLineGroup.value?.staStyleChain, cs.config.staStyleChain])
})
const lineStaParamFallbacks = computed(()=>
    staStyleParamFallbacksOf(lineStaParamRows.value, myLineGroup.value?.staStyleParams))
//行级"来源样式"标注（2026-12-08 diy/todo ③）：线级面板无单一单元实例可探针，
//只标注参数由哪个样式声明；接管状态逐单元判定，见各点面板
const lineStaRowNotes = computed(()=> nameOnlyRowNotes(lineStaParamRows.value, staStyleNameOf))
//存档无可用的自定义车站样式时，车站样式区块只显示引导文案（2026-11-13）
const hasStaStyles = computed(()=> (save.value?.staStyles?.length ?? 0) > 0)
//线路级文字标签样式链（2026-11-29，标签样式级联）：本线链编辑器 + 级联预览；
//仅对 forId 指向本线路的标签生效；支线不生效（跟随主线），只显示提示
const lineTagCascadePreview = computed(()=>
    describeTagStyleCascade({ kind: 'line', line: props.line }))
const hasTagStyles = computed(()=> (save.value?.tagStyles?.length ?? 0) > 0)
//线路级文字标签样式参数（2026-11-29，参数分层）：声明并集取本线链 → 所属组链
//→ 全局链；fallback = 所属组 ?? 全局 ?? 声明默认（线级值在决议中压过组/全局）
const lineTagParamRows = computed(()=>{
    if(haveParent.value)
        return []
    return tagStyleLeveledParamDecls(
        [props.line.tagStyleChain, myLineGroup.value?.tagStyleChain, cs.config.tagStyleChain])
})
const lineTagParamFallbacks = computed(()=>
    tagStyleParamFallbacksOf(lineTagParamRows.value, myLineGroup.value?.tagStyleParams))
const lineTagRowNotes = computed(()=> nameOnlyRowNotes(lineTagParamRows.value, tagStyleNameOf))

// 支线渐变色（gradient 存在即启用）
const gradient = computed(()=>props.line.gradient)
const gradientAttach = computed(()=>{
    if(!props.line.gradient)
        return undefined
    return detectLineAttachEnd(props.line, save.value?.lines)
})
// 目标颜色三种模式：自动（null/null）/ 手动指定（targetColor）/ 指定线路（targetLine）
const gradientTargetMode = computed(()=>{
    const g = props.line.gradient
    if(!g)
        return 'auto'
    if(g.targetLine != null)
        return 'line'
    if(g.targetColor != null)
        return 'manual'
    return 'auto'
})
/** 本线路两端"接着"的所有其他线路（指定线路模式的候选；同一端有多条时全部列出；排除 parent） */
const gradientConnectedLines = computed(()=>{
    const lines = save.value?.lines
    if(!lines)
        return []
    const res: Line[] = []
    for(const end of [0, 1] as const){
        for(const l of attachesOfEnd(props.line, lines, end)){
            if(l.id === props.line.parent || res.some(x => x.id === l.id))
                continue
            res.push(l)
        }
    }
    return res
})
const gradientTargetLineId = computed<number|undefined>({
    get: () => props.line.gradient?.targetLine ?? undefined,
    set: (v) => {
        const g = props.line.gradient
        if(g)
            g.targetLine = v ?? null
    }
})
function setGradientTargetMode(mode: string){
    const g = props.line.gradient
    if(!g)
        return
    if(mode === 'manual'){
        g.targetLine = null
        g.targetColor = lineStateStore.getLineActualColor(props.line)
    }
    else if(mode === 'line'){
        g.targetColor = null
        const connected = gradientConnectedLines.value
        if(g.targetLine == null || g.targetLine === props.line.parent
            || !connected.some(x => x.id === g.targetLine))
            g.targetLine = connected[0]?.id ?? null
    }
    else{
        g.targetLine = null
        g.targetColor = null
    }
}
const gradientTargetColor = computed<string|undefined>({
    get: () => props.line.gradient?.targetColor ?? undefined,
    set: (v) => {
        const g = props.line.gradient
        if(g)
            g.targetColor = v
    }
})
function enableGradient(){
    props.line.gradient = { range: [...LINE_GRADIENT_AUTO_RANGE] }
}
function disableGradient(){
    if(window.confirm('确定要关闭本线路的渐变色吗？这会使设置丢失')){
        props.line.gradient = undefined
    }
}
function setGradientAngleMode(manual: boolean){
    const g = props.line.gradient
    if(!g)
        return
    g.angle = manual ? (g.angle ?? 0) : undefined
}
const gradientAngleDeg = computed({
    get: () => {
        const a = props.line.gradient?.angle
        return a === undefined ? 0 : Math.round(a * 180 / Math.PI * 10) / 10
    },
    set: (v: number) => {
        const g = props.line.gradient
        if(g)
            g.angle = v * Math.PI / 180
    }
})
const gradientRangeFromPct = computed({
    get: () => props.line.gradient?.range ? Math.round(props.line.gradient.range[0] * 100) : 25,
    set: (v: number) => {
        const g = props.line.gradient
        if(!g)
            return
        const range = g.range ?? [...LINE_GRADIENT_AUTO_RANGE]
        const pct = Math.min(100, Math.max(0, v))
        const other = Math.round(range[1] * 100)
        // 第一个必须 <= 第二个；不合法时交换两值
        g.range = pct > other ? [other / 100, pct / 100] : [pct / 100, other / 100]
    }
})
const gradientRangeToPct = computed({
    get: () => props.line.gradient?.range ? Math.round(props.line.gradient.range[1] * 100) : 75,
    set: (v: number) => {
        const g = props.line.gradient
        if(!g)
            return
        const range = g.range ?? [...LINE_GRADIENT_AUTO_RANGE]
        const pct = Math.min(100, Math.max(0, v))
        const other = Math.round(range[0] * 100)
        // 第一个必须 <= 第二个；不合法时交换两值
        g.range = pct < other ? [pct / 100, other / 100] : [other / 100, pct / 100]
    }
})
/** 渐变范围记忆：写入当前值（去重）、应用、删除 */
const gradientRangeMemories = computed<[number, number][]>(()=>
    elc.gradientRangeMemory
)
function writeGradientRangeMemory(){
    const from = gradientRangeFromPct.value, to = gradientRangeToPct.value
    const entry: [number, number] = [Math.min(from, to), Math.max(from, to)]
    if(gradientRangeMemories.value.some(x => x[0] === entry[0] && x[1] === entry[1])){
        showPop('该范围已在记忆中', 'info')
        return
    }
    gradientRangeMemories.value.push(entry)
    sortGradientRangeMemories()
    showPop('已写入记忆', 'success')
}
/** 左值升序，左值相同按右值升序；历史持久化的乱序数据在挂载时一并整理 */
function sortGradientRangeMemories(){
    elc.gradientRangeMemory.sort((a, b)=> a[0] - b[0] || a[1] - b[1])
}
onMounted(sortGradientRangeMemories)
function applyGradientRangeMemory(entry: [number, number]){
    const g = props.line.gradient
    if(g)
        g.range = [entry[0] / 100, entry[1] / 100]
}
function removeGradientRangeMemory(entry: [number, number]){
    const list = gradientRangeMemories.value
    const idx = list.indexOf(entry)
    if(idx >= 0)
        list.splice(idx, 1)
}
let gradientReportTimer = 0
watch(() => props.line.gradient, () => {
    window.clearTimeout(gradientReportTimer)
    gradientReportTimer = window.setTimeout(() => {
        envStore.lineInfoChanged(props.line)
    }, 500)
}, { deep: true })

const picker0 = useTemplateRef('picker0')
const picker1 = useTemplateRef('picker1')
const gradientPicker = useTemplateRef('gradientPicker')
function closePickers(){
    picker0.value?.close()
    picker1.value?.close()
    gradientPicker.value?.closePanel()
}
const pickerEntryStyles:CSSProperties = {
    width: '240px', height: '26px'
}

/**
 * 防抖机制：停止操作一段时间后触发重绘，且按需重新计算车站团
 * 通过 watch 监听线路属性变化，自动聚合 staSizeChanged
 */
let reportExecTimer = 0
let reportExecSizeChanged = false
const sizeRelatedFields = new Set<keyof Line>(['width', 'style', 'ptSize', 'ptSnapSize', 'ptNameSnapSize'])
watch(() => {
    const l = props.line
    return {
        name: l.name,
        nameSub: l.nameSub,
        nameShort: l.nameShort,
        width: l.width,
        style: l.style,
        ptNameSize: l.ptNameSize,
        ptNameSSize: l.ptNameSSize,
        ptNameSnapSize: l.ptNameSnapSize,
        ptSize: l.ptSize,
        ptSnapSize: l.ptSnapSize,
        isFilled: l.isFilled,
        carpet: l.carpet,
        carpetWidth: l.carpetWidth,
        carpetOpacity: l.carpetOpacity,
        zIndex: l.zIndex,
        tagTextColor: l.tagTextColor,
        cap: l.cap,
        isFake: l.isFake,
        terrainSmooth: l.terrainSmooth,
    }
}, (newVal, oldVal) => {
    if (!oldVal) return
    const changedFields = Object.keys(newVal).filter(k =>
        (newVal as any)[k] !== (oldVal as any)[k]
    ) as (keyof Line)[]
    const staSizeChanged = changedFields.some(f => sizeRelatedFields.has(f))
    window.clearTimeout(reportExecTimer)
    reportExecSizeChanged = reportExecSizeChanged || staSizeChanged
    reportExecTimer = window.setTimeout(() => {
        envStore.lineInfoChanged(props.line, reportExecSizeChanged)
        reportExecSizeChanged = false
    }, 500)
}, { deep: false })

const sidebar = useTemplateRef('sidebar')
defineExpose({
    open: ()=>{sidebar.value?.extend()}, 
    fold: ()=>{sidebar.value?.fold()}
})

// ===== 线路简称与站点编号（数据仅供自定义车站样式使用，内置样式不渲染）=====
const nameShortEdit = computed<string>({
    get: () => props.line.nameShort ?? '',
    set: (v) => { props.line.nameShort = v || undefined }
})
const nameShortAutoPromptShow = ref(false)
type NameShortAutoScope = 'this' | 'noNameShort' | 'all'
const nameShortAutoScope = ref<NameShortAutoScope>('this')
/** 单数字结果是否补0（"2"→"02"） */
const nameShortAutoPadZero = ref(false)
function applyShortNameAuto(){
    const scope = nameShortAutoScope.value
    const all = save.value?.lines ?? []
    const targets = scope === 'this' ? [props.line]
        : scope === 'noNameShort' ? all.filter(l => !l.nameShort)
        : all
    let count = 0
    let lastSn = ''
    for(const l of targets){
        const sn = genLineNameShort(l.name ?? '', nameShortAutoPadZero.value)
        if(!sn)
            continue
        l.nameShort = sn
        lastSn = sn
        count++
        envStore.lineInfoChanged(l)
    }
    nameShortAutoPromptShow.value = false
    if(count === 1)
        showPop(`已生成“${lastSn}”`, 'success')
    else if(count > 1)
        showPop(`已为${count}个线路生成`, 'success')
    else
        showPop('没有生成任何简称', 'warning')
}

// ===== 自动生成车站编号（写入 ControlPoint.staNumberPerLine，仅供自定义车站样式）=====
const staNumberAutoPromptShow = ref(false)
type StaNumberTarget = 'all' | 'unnumbered'
const staNumberTarget = ref<StaNumberTarget>('all')
const staNumberBaseId = ref<number>()
type StaNumberDir = 'prev' | 'next'
const staNumberDir = ref<StaNumberDir>('next')
const staNumberPadZero = ref(false)
const staNumberStart = ref<0 | 1>(1)
/** 参与编号的 sta 点（按线路顺序；环线闭合点仅开头一次） */
const staNumberPts = computed<ControlPoint[]>(() => {
    const res: ControlPoint[] = []
    for (const ptId of staNumberOrderPtIds(props.line.pts)) {
        const pt = saveStore.getPtById(ptId)
        if (pt && pt.sta === ControlPointSta.sta)
            res.push(pt)
    }
    return res
})
function staPtDisplayName(pt: ControlPoint){
    const n = pt.name?.trim()
    return n ? n : `#${pt.id}`
}
const staNumberBaseIdx = computed(() =>
    staNumberPts.value.findIndex(p => p.id === staNumberBaseId.value))
/** 正数方向选项仅在基准不是头/尾站时出现（头站只能朝下一站、尾站只能朝上一站） */
const staNumberShowDir = computed(() => {
    const i = staNumberBaseIdx.value
    return i > 0 && i < staNumberPts.value.length - 1
})
function openStaNumberAutoPrompt(){
    staNumberTarget.value = 'all'
    staNumberDir.value = 'next'
    staNumberPadZero.value = false
    staNumberStart.value = 1
    staNumberBaseId.value = staNumberPts.value[0]?.id
    staNumberAutoPromptShow.value = true
}
function applyStaNumberAuto(){
    const pts = staNumberPts.value
    const baseIdx = staNumberBaseIdx.value
    if (baseIdx < 0)
        return
    let dir: StaNumberDir = staNumberDir.value
    if (baseIdx === 0)
        dir = 'next'
    else if (baseIdx === pts.length - 1)
        dir = 'prev'
    const lineId = props.line.id
    const onlyUnnumbered = staNumberTarget.value === 'unnumbered'
    const assigns = assignStaNumbers(
        pts.map(p => ({ ptId: p.id, skip: !!p.staNumberSkipPerLine?.[lineId] })),
        baseIdx, dir, staNumberStart.value, staNumberPadZero.value)
    let count = 0
    for(const a of assigns){
        const pt = saveStore.getPtById(a.ptId)
        if(!pt)
            continue
        if(onlyUnnumbered && pt.staNumberPerLine?.[lineId])
            continue
        pt.staNumberPerLine = { ...pt.staNumberPerLine, [lineId]: a.num }
        count++
    }
    staNumberAutoPromptShow.value = false
    envStore.lineInfoChanged(props.line)
    showPop(`已为${count}个车站编号`, 'success')
}
const emit = defineEmits<{
    (e:'colorUpdated'):void
    (e:'openSliceEditor'):void
}>()

function init(){
    ensureLineNumOptionsNum()
    const gId = props.line.group
    const group = myUsableLineGroups.value.find(x=>x.id===gId)
    if(!group)
        props.line.group = undefined
}
watch(props.line, ()=>{
    ensureLineNumOptionsNum()
})
function ensureLineNumOptionsNum(){
    props.line.width ||= 1
    props.line.style ||= 0
    props.line.ptNameSize ||= 0
    props.line.ptNameSSize ||= 0
    props.line.ptNameSnapSize ||= 0
    props.line.ptSnapSize ||= 0
    props.line.ptSize ||= 0
    props.line.zIndex ||= 0
}

function foldHander(){
    if(envStore.activeLine){
        envStore.cancelActive()
        envStore.closeOps()
    }
}

onMounted(()=>{
    init()
})
</script>

<template>
<SideBar ref="sidebar" @extend="init" @click="closePickers" @fold="foldHander">
<div class="options">
    <table class="fullWidth"><tbody>
    <tr>
        <td colspan="2" class="nameAndColorTd">
            <div>
                <input v-model.lazy.trim="line.name" placeholder="请输入线路名称"/>
                <input v-model.lazy.trim="line.nameSub" placeholder="请输入线路副名称"/>
                <template v-if="!haveParent">
                    <ColorPickerForLine ref="picker0" v-if="line.type===LineType.common" :line="line"
                        :entry-styles="pickerEntryStyles" @color-updated="emit('colorUpdated')"></ColorPickerForLine> 
                    <ColorPickerForTerrain ref="picker1" v-if="line.type===LineType.terrain" :line="line"
                        :entry-styles="pickerEntryStyles" @color-updated="emit('colorUpdated')"></ColorPickerForTerrain>
                </template>
            </div>
        </td>
    </tr>
    <template v-if="!haveParent">
    <tr>
        <td>分组</td>
        <td>
            <select v-model="line.group" @change="saveStore.ensureLinesOrdered();envStore.lineInfoChanged(line)">
                <option :value="undefined">默认分组</option>
                <option v-for="group in myUsableLineGroups" :value="group.id">
                    {{ group.name }}
                </option>
            </select>
            <div class="smallNote">
                可在设置-线路组中添加可选的分组
            </div>
        </td>
    </tr>
    <tr>
        <td>线宽</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.width"
                :min="lineWidthRange.min"
                :max="lineWidthRange.max"
                :step="lineWidthRange.step"
                />
            <input v-if="line.type===LineType.terrain" type="number"
                v-model.number.lazy="props.line.width"/>
            <div v-else>{{ props.line.width }}×</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>样式</td>
        <td>
            <select v-model="props.line.style">
                <option :value="0">默认</option>
                <option v-for="style in selectableLineStyles" :value="style.id">
                    {{ style.name }}
                </option>
            </select>
            <div v-if="lineStyleShadowedBySlices" class="smallNoteVital">
                当前线路的<b>所有区间</b>均被样式片段覆盖，本设置不会生效
            </div>
            <div v-else class="smallNote">(可在设置-线路样式<br/>自定义更多选项)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td colspan="2">
            <!-- flex 布局必须放在内层 div 上：td 自身 display:flex 会脱离表格布局，
                 colspan 失效并被包进只占一列的匿名单元格 -->
            <div class="staStyleChainCell">
                <div class="groupStyleTitle">车站样式</div>
                <StaStyleChainEditor :target="line">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="lineStaParamRows.length > 0"
                            :target="line"
                            :rows="lineStaParamRows"
                            :fallbacks="lineStaParamFallbacks"
                            :row-notes="lineStaRowNotes"
                            fallback-label="跟随上级"
                            level-label="本线路" />
                    </template>
                </StaStyleChainEditor>
                <template v-if="hasStaStyles">
                    <div class="staPriorityRow">
                        <span>优先级</span>
                        <input type="number" :value="line.staStylePriority" placeholder="0"
                            @change="commitStaStylePriority"/>
                    </div>
                    <div class="smallNote">
                        同站多条线路都设了样式时<br/>优先级值大的线路接管
                    </div>
                    <StaStyleCascadePreview :preview="lineCascadePreview" />
                </template>
            </div>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <div class="staStyleChainCell">
                <div class="groupStyleTitle">标签样式</div>
                <TagStyleChainEditor :target="line">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="lineTagParamRows.length > 0"
                            :target="line"
                            field="tagStyleParams"
                            :rows="lineTagParamRows"
                            :fallbacks="lineTagParamFallbacks"
                            :row-notes="lineTagRowNotes"
                            fallback-label="跟随上级"
                            level-label="本线路" />
                    </template>
                </TagStyleChainEditor>
                <template v-if="hasTagStyles">
                    <div class="smallNote">
                        仅对 forId 指向本线路的标签生效<br/>未设置时顺延给所属线路组、全局
                    </div>
                    <TagStyleCascadePreview :preview="lineTagCascadePreview" />
                </template>
            </div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>站名</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.ptNameSize"
                :min="0"
                :max="2"
                :step="0.25"
                />
            <input type="number" v-model.number.lazy="props.line.ptNameSize"
                :min="0"
                :max="2"
                :step="0.05"
                />
            <div class="smallNote">(设为0使用"设置-线宽对应<br/>车站尺寸"中的全局设置)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>副站名</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.ptNameSSize"
                :min="0"
                :max="2"
                :step="0.25"
                />
            <input type="number" v-model.number.lazy="props.line.ptNameSSize"
                :min="0"
                :max="2"
                :step="0.05"
                />
            <div class="smallNote">(设为0使用"设置-线宽对应<br/>车站尺寸"中"副站名"的全局设置，<br/>均未设置时跟随"站名"尺寸)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>车站</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.ptSize"
                :min="0"
                :max="2"
                :step="0.25"
                />
            <input type="number" v-model.number.lazy="props.line.ptSize"
                :min="0"
                :max="2"
                :step="0.05"
                />
            <div class="smallNote">(设为0使用"设置-线宽对应<br/>车站尺寸"中的全局设置)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>站间<br/>吸附</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.ptSnapSize"
                :min="0"
                :max="2"
                :step="0.25"
                />
            <input type="number" v-model.number.lazy="props.line.ptSnapSize"
                :min="0"
                :max="2"
                :step="0.05"
                />
            <div class="smallNote">(设为0使用"设置-线宽对应<br/>车站尺寸"中的全局设置)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>站名<br/>吸附</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.ptNameSnapSize"
                :min="0"
                :max="2"
                :step="0.25"
                />
            <input type="number" v-model.number.lazy="props.line.ptNameSnapSize"
                :min="0"
                :max="2"
                :step="0.05"
                />
            <div class="smallNote">(设为0使用"设置-线宽对应<br/>车站尺寸"中的全局设置)</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.terrain">
        <td>填充</td>
        <td>
            <input type="checkbox" v-model="line.isFilled"/>
            <div class="smallNote">勾选本项时<br/>地形必须是环形</div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>白边</td>
        <td>
            <select v-model="line.carpet">
                <option :value="true">开启</option>
                <option :value="false">关闭</option>
                <option :value="undefined">默认</option>
            </select>
            <div class="smallNote">
                线路底层的白边
                <br/>默认跟随全局设置
            </div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>白边<br/>宽度</td>
        <td>
            <button v-if="line.carpetWidth===undefined" class="lite"
                @click="line.carpetWidth=cs.config.lineCarpetWiden">此处单独设置</button>
            <template v-else>
                <div class="viewableRange">
                    <input type="range" v-model.number="line.carpetWidth" :min="0" :max="30" :step="1"/>
                    <input type="number" v-model.number.lazy="line.carpetWidth" :min="0" :max="30" :step="1"/>
                </div>
                <button class="lite" @click="line.carpetWidth=undefined">恢复跟随全局</button>
            </template>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>白边<br/>不透<br/>明度</td>
        <td>
            <button v-if="line.carpetOpacity===undefined" class="lite"
                @click="line.carpetOpacity=cs.config.lineCarpetOpacity">此处单独设置</button>
            <template v-else>
                <div class="viewableRange">
                    <input type="range" v-model.number="line.carpetOpacity" :min="0" :max="1" :step="0.1"/>
                    <input type="number" v-model.number.lazy="line.carpetOpacity" :min="0" :max="1" :step="0.05"/>
                </div>
                <button class="lite" @click="line.carpetOpacity=undefined">恢复跟随全局</button>
            </template>
        </td>
    </tr>
    <tr>
    <td>层级</td>
        <td class="viewableRange">
            <input type="range" v-model.number="props.line.zIndex"
                :min="-9"
                :max="9"
                :step="1"
                />
            <input type="number" v-model.number.lazy="props.line.zIndex"/>
            <div v-if="!props.line.zIndex" class="smallNote">
                控制线路的显示顺序<br/>高层级会盖住低层级
            </div>
            <div v-else-if="lineZIndexSameLines.length>0" class="smallNote sameZIndexLines">
                使用该层级的其他线路：<br/>
                <span v-for="szl in lineZIndexSameLines" :style="{color:szl.c}">{{ szl.n }}</span>
            </div>
            <div v-else class="smallNote">
                使用该层级的其他线路：<br/>
                <span>无</span>
            </div>
        </td>
    </tr>
    <tr>
        <td>标签<br/>创建</td>
        <td>
            <button @click="envStore.createTextTag(line.id)" class="minor">
                点击创建
            </button>
        </td>
    </tr>
    <tr v-if="line.type===LineType.common">
        <td>标签<br/>文字</td>
        <td>
            <div class="selectItem">
                <select v-model="line.tagTextColor">
                    <option :value="undefined">自动颜色</option>
                    <option :value="'black'">固定黑色</option>
                    <option :value="'white'">固定白色</option>
                </select>
            </div>
        </td>
    </tr>
    <tr>
        <td>片段</td>
        <td>
            <button @click="emit('openSliceEditor')" class="minor">管理片段</button>
            <div class="smallNote">管理该线路的样式片段和时间片段</div>
        </td>
    </tr>
    <tr v-if="!line.parent && line.type===LineType.common">
        <td>归为<br/>支线</td>
        <td v-if="!haveChildren">
            <select v-model="selectedForParentAssignment" style="max-width: 160px;">
                <option :value="undefined">无所属</option>
                <option v-for="l in selectableParent"
                    :value="l.id">{{ l.name ?? '未命名线路' }}</option>
            </select><br/>
            <button v-if="selectedForParentAssignment" @click="assignParent">归为选中线路的支线</button>
        </td>
        <td v-else>
            <div class="smallNote">请先删除该线路的支线</div>
        </td>
    </tr>
    <tr>
        <td>端点</td>
        <td>
            <select v-model="line.cap">
                <option :value="undefined">默认</option>
                <option :value="'butt'">方头</option>
                <option :value="'round'">圆头</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>伪线</td>
        <td>
            <input v-model="line.isFake" type="checkbox"/>
            <div class="smallNote">
                如果线路是类似"图例"的作用<br/>
                请勾选，将不会出现在略缩图中<br/>
                也不会被算入线路数量
            </div>
        </td>
    </tr>
    <tr v-if="line.type===LineType.terrain">
        <td>地形<br/>平滑</td>
        <td>
            <select v-model="line.terrainSmooth">
                <option :value="undefined">默认</option>
                <option :value="'offIfAll'">弱关闭</option>
                <option :value="'offIfAny'">强关闭</option>
            </select>
            <div class="smallNote">
                默认：跟随全局设置<br/>
                弱关闭：交汇处所有地形<br/>都弱关闭时才关闭平滑<br/>
                强关闭：交汇处任一地形<br/>强关闭即关闭平滑
            </div>
        </td>
    </tr>
    <tr>
        <td>线路简称<br/>和站点编号</td>
        <td>
            <input v-model.lazy.trim="nameShortEdit" class="nameShortInput" placeholder="线路简称"/>
            <button class="minor" @click="nameShortAutoPromptShow = true">自动生成</button>
            <button class="minor" @click="openStaNumberAutoPrompt">自动生成车站编号</button>
            <div class="smallNote">
                数据仅供自定义车站样式使用<br/>内置样式不会显示
            </div>
        </td>
    </tr>
    </template>
    </tbody></table>
    <table v-if="haveParent" class="fullWidth"><tbody>
        <tr v-if="line.type===LineType.common">
            <td>样式</td>
            <td>
                <select v-model="props.line.style">
                    <option :value="-1">跟随主线</option>
                    <option :value="0">默认</option>
                    <option v-for="style in selectableLineStyles" :value="style.id">
                        {{ style.name }}
                    </option>
                </select>
                <div v-if="lineStyleShadowedBySlices" class="smallNoteVital">
                    当前线路的<b>所有区间</b>均被样式片段覆盖，此处设置不会生效
                </div>
                <template v-else>
                    <div class="smallNote">(可在设置-线路样式<br/>自定义更多选项)</div>
                    <div class="smallNote">注意：支线与主线样式不同时，<br/>分叉处的半透明的样式颜色会重叠。<br/>如果要避免颜色重叠变深，<br/>请确保使用同一个样式，<br/>或设置样式透明度为1。</div>
                </template>
            </td>
        </tr>
        <tr>
            <td>标签<br/>创建</td>
            <td>
                <button @click="envStore.createTextTag(line.id)" class="minor">
                    点击创建
                </button>
            </td>
        </tr>
        <tr v-if="line.type===LineType.common">
            <td>车站<br/>样式</td>
            <td>
                <div class="smallNote">
                    本线路为支线<br/>车站样式跟随主线「{{ mainLineName }}」<br/>此处设置不生效
                </div>
            </td>
        </tr>
        <tr>
            <td>标签<br/>样式</td>
            <td>
                <div class="smallNote">
                    本线路为支线<br/>标签样式跟随主线「{{ mainLineName }}」<br/>此处设置不生效
                </div>
            </td>
        </tr>
        <tr v-if="line.type===LineType.common">
            <td>渐变</td>
            <td>
                <button v-if="!gradient" class="minor" @click="enableGradient">启用渐变色</button>
                <button v-else class="minor" @click="disableGradient">关闭渐变色</button>
            </td>
        </tr>
        <template v-if="gradient && line.type===LineType.common">
        <tr>
            <td>目标<br/>颜色</td>
            <td>
                <select :value="gradientTargetMode"
                    @change="setGradientTargetMode(($event.target as HTMLSelectElement).value)">
                    <option value="auto">自动</option>
                    <option value="manual">手动指定</option>
                    <option value="line">指定线路</option>
                </select>
                <div v-if="gradientTargetMode==='auto'">
                    <div v-if="gradientAttach" class="smallNote">
                        从末端所接线路获取：{{ gradientAttach.targetLine.name || '未命名线路' }}
                    </div>
                    <div v-if="gradientConnectedLines.length>1" class="smallNote">
                        如效果不理想，请改用“指定线路”模式
                    </div>
                    <div v-if="gradientConnectedLines.length===0" class="smallNoteVital">
                        请将本线路接到其他线路上<br>确保两者共享节点
                    </div>
                </div>
                <div v-else-if="gradientTargetMode==='line'">
                    <select v-if="gradientConnectedLines.length>0" v-model.number="gradientTargetLineId">
                        <option v-for="x in gradientConnectedLines" :value="x.id">
                            {{ x.name || '未命名线路' }}
                        </option>
                    </select>
                    <div v-else class="smallNoteVital">
                        请将本线路末端连接其他线路<br>确保两者共享节点
                    </div>
                </div>
                <div v-else class="gradientPickerEntry">
                    <AuColorPicker ref="gradientPicker" v-model="gradientTargetColor"
                        :pos="-120" :entry-respond-delay="1" :panel-click-stop-propagation="true">
                    </AuColorPicker>
                </div>
            </td>
        </tr>
        <tr>
            <td>渐变<br/>角度</td>
            <td>
                <select :value="gradient.angle===undefined ? 'auto' : 'manual'"
                    @change="setGradientAngleMode(($event.target as HTMLSelectElement).value === 'manual')">
                    <option value="auto">自动</option>
                    <option value="manual">手动指定</option>
                </select>
                <div v-if="gradient.angle!==undefined" class="viewableRange">
                    <input type="range" v-model.number="gradientAngleDeg" :min="-180" :max="180" :step="10"/>
                    <div>{{ gradientAngleDeg }}°</div>
                    <div class="smallNote">0=向右，逆时针为正</div>
                </div>
                <div v-else class="smallNote">沿两端点连线方向</div>
            </td>
        </tr>
        <tr>
            <td>渐变<br/>范围</td>
            <td>
                <div class="viewableRange">
                    <div class="rangeWithInput">
                        <input type="range" v-model.number="gradientRangeFromPct" :min="0" :max="100" :step="1"/>
                        <input type="number" v-model.number.lazy="gradientRangeFromPct" :min="0" :max="100" :step="1"/>
                    </div>
                    <div class="rangeWithInput">
                        <input type="range" v-model.number="gradientRangeToPct" :min="0" :max="100" :step="1"/>
                        <input type="number" v-model.number.lazy="gradientRangeToPct" :min="0" :max="100" :step="1"/>
                    </div>
                </div>
                <div class="smallNote">{{ gradientRangeFromPct }}% → {{ gradientRangeToPct }}%（沿线百分比）</div>
                <div class="gradientRangeMemory">
                    <button class="lite" @click="writeGradientRangeMemory">写入记忆</button>
                    <div v-if="gradientRangeMemories.length>0" class="gradientRangeMemoryList">
                        <div v-for="entry in gradientRangeMemories" :key="`${entry[0]}-${entry[1]}`" class="gradientRangeMemoryItem">
                            <span class="memoryText" @click="applyGradientRangeMemory(entry)">
                                {{ entry[0] }}%→{{ entry[1] }}%
                            </span>
                            <button class="lite cancel" @click="removeGradientRangeMemory(entry)">×</button>
                        </div>
                    </div>
                    <div v-if="gradientRangeMemories.length>0" class="smallNote">点击记忆值可应用到当前设置</div>
                </div>
            </td>
        </tr>
        <tr>
            <td>翻转<br/>方向</td>
            <td>
                <input type="checkbox" v-model="gradient.flipped"/>
                <div class="smallNote">交换渐变两端的颜色</div>
            </td>
        </tr>
        </template>
        <tr>
            <td>片段</td>
            <td>
                <button @click="emit('openSliceEditor')" class="minor">管理片段</button>
                <div class="smallNote">管理该线路的样式片段和时间片段</div>
            </td>
        </tr>
        <tr>
            <td colspan="2" class="mediumNote">本线路为支线<br/>大部分设置暂不支持单独调整<br/>请对其所属的主线进行设置</td>
        </tr>
    </tbody></table>
</div>
<div class="smallNote" style="text-align: center;margin-bottom: 60px;"><b>
    提示：右键点击线路可直接打开本菜单
</b></div>
<Prompt v-if="nameShortAutoPromptShow" bg-click-close
    @close="nameShortAutoPromptShow = false">
    <div class="nameShortAuto">
        <div class="mediumNote">按线路名称自动生成简称：</div>
        <select v-model="nameShortAutoScope">
            <option value="this">仅本线路</option>
            <option value="noNameShort">所有无简称线路</option>
            <option value="all">所有线路</option>
        </select>
        <select v-model="nameShortAutoPadZero">
            <option :value="false">不补0</option>
            <option :value="true">单数字补0</option>
        </select>
        <button @click="applyShortNameAuto">自动生成</button>
        <div class="smallNote">
            取线路名称开头的字母/数字（至多3个）<br/>
            名称开头没有字母/数字时，取第一个字符
        </div>
    </div>
</Prompt>
<Prompt v-if="staNumberAutoPromptShow" bg-click-close
    @close="staNumberAutoPromptShow = false">
    <div class="staNumberAuto">
        <div class="mediumNote">为本线路车站自动生成编号：</div>
        <div class="labelSelectPair">
            <label>目标</label>
            <select v-model="staNumberTarget">
                <option value="all">本线所有站</option>
                <option value="unnumbered">本线未编号站</option>
            </select>
        </div>
        <div class="labelSelectPair">
            <label>基准</label>
            <select v-model.number="staNumberBaseId">
                <option v-for="pt in staNumberPts" :value="pt.id">{{ staPtDisplayName(pt) }}</option>
            </select>
        </div>
        <div v-if="staNumberShowDir" class="labelSelectPair">
            <label>正数方向</label>
            <select v-model="staNumberDir">
                <option value="prev">上一站：{{ staPtDisplayName(staNumberPts[staNumberBaseIdx - 1]) }}</option>
                <option value="next">下一站：{{ staPtDisplayName(staNumberPts[staNumberBaseIdx + 1]) }}</option>
            </select>
        </div>
        <div class="labelSelectPair">
            <label>补0</label>
            <select v-model="staNumberPadZero">
                <option :value="false">不补0</option>
                <option :value="true">单数字补0</option>
            </select>
        </div>
        <div class="labelSelectPair">
            <label>起始值</label>
            <select v-model.number="staNumberStart">
                <option :value="0">0</option>
                <option :value="1">1</option>
            </select>
        </div>
        <button @click="applyStaNumberAuto">自动生成</button>
        <div class="smallNote">
            基准点取起始值，正数方向逐站递增<br/>
            反方向逐站编为 -1、-2…
        </div>
    </div>
</Prompt>
</SideBar>
</template>

<style scoped lang="scss">
.rangeWithInput{
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
}
.gradientRangeMemory{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    margin-top: 16px;
    &>.lite{
        text-decoration: underline;
    }
}
.gradientRangeMemoryList{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    .gradientRangeMemoryItem{
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 130px;
        background-color: #eee;
        padding: 2px 6px;
        .memoryText{
            cursor: pointer;
            font-size: 14px;
            &:hover{
                text-decoration: underline;
            }
        }
        .memoryDelete{
            padding: 0 8px;
        }
    }
}
.nameAndColorTd{
    background-color: white;
    &>div{
        padding: 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 5px;
        input{
            background-color: #eee;
            text-align: center;
            margin: 0px;
            font-size: 14px;
            width: 240px;
            border: none;
        }
        input:first-child{
            font-size: 18px;
        }
    }
}
.gradientPickerEntry{
    &:deep(.acp){
        margin: auto;
    }
}
.sameZIndexLines{
    max-width: 200px;
    span{
        margin-right: 3px;
        white-space: nowrap;
    }
}
.staStyleChainCell{
    display: flex;
    flex-direction: column;
    gap: 6px;
    .groupStyleTitle{
        font-size: 13px;
        color: #666;
        font-weight: bold;
        text-align: center;
    }
    .staPriorityRow{
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: 13px;
        input{
            width: 60px;
            margin: 0;
        }
    }
}
.nameShortInput{
    width: 100px;
    margin-right: 6px;
}
.nameShortAuto{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    select{
        max-width: 200px;
    }
}
.staNumberAuto{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    min-width: 240px;
}
.labelSelectPair{
    display: flex;
    align-items: center;
    gap: 8px;
    label{
        white-space: nowrap;
    }
    select{
        max-width: 180px;
    }
}
</style>