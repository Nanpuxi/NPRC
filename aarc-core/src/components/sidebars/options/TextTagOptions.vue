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
import { LineType, TextTag } from 'aarc-core/models/save';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import SideBar from '../../common/SideBar.vue';
import { AuColorPicker } from '@aurouscia/au-color-picker';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { useIconStore } from 'aarc-core/models/stores/iconStore';
import { storeToRefs } from 'pinia';
import FontInput from '../shared/FontInput.vue';
import AngleInput from '../shared/AngleInput.vue';
import StyleParamsForm from '../configs/shared/StyleParamsForm.vue';
import { suspendSelectionPropSync } from 'aarc-core/models/stores/utils/selectionPropSync';
import { TagStyleChain } from 'aarc-core/models/cvs/tagStyle/chain';
import { getTagStyleForTag, resolveTagCascadeOwners } from 'aarc-core/models/cvs/tagStyle/cascade';
import { describeTagStyleCascade, tagStyleClaimNotesForTag } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe';
import { rowNotesByParamName } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';
import TagStyleChainEditor from '../configs/shared/TagStyleChainEditor.vue';
import TagStyleCascadePreview from '../configs/shared/TagStyleCascadePreview.vue';
import { resolveStyleParams, StyleParamDecl, StyleParamValue, StyleParamValues } from 'aarc-core/models/cvs/recordCanvas/params';
import { rerenderForParamPreview } from 'aarc-core/models/cvs/sandboxParamPreview';
import { debounce } from 'aarc-core/utils/lang/debounce';

const cs = useConfigStore()
const saveStore = useSaveStore()
const iconStore = useIconStore()
const { prefixSelected } = storeToRefs(iconStore)

const sidebar = useTemplateRef('sidebar')
const picker1 = useTemplateRef('picker1')
const picker2 = useTemplateRef('picker2')

const editing = ref<TextTag>()
const pinyinPresetRefStale = computed(()=>{
    const ref = editing.value?.pinyinConvertPreset
    return typeof ref === 'string' && !cs.config.pinyinConvertPresets.some(p=>p.name===ref)
})
function startEditing(tag: TextTag) {
    editing.value = tag
    //补默认值不是用户编辑：挂起多选同步，避免初始化写入传播给选区
    const resumeSync = suspendSelectionPropSync()
    try{
        if(tag.forId && tag.padding === undefined)
            tag.padding = 0
        if(tag.forId && tag.width === undefined)
            tag.width = 0
        if(!tag.textOp) 
            tag.textOp = { size:0, color: cs.config.textTagFontColorHex }
        if(!tag.textSOp)
            tag.textSOp = { size:0, color: cs.config.textTagSubFontColorHex }
        if(!tag.opacity)
            tag.opacity = 1
        if(tag.zIndex === undefined)
            tag.zIndex = 0
    }
    finally{
        resumeSync()
    }
    picker1.value?.enforceTo(tag.textOp?.color || '#000000')
    picker2.value?.enforceTo(tag.textSOp?.color || '#000000')
    iconStore.enforcePrefixSelectedTo(tag.icon??0)
    sidebar.value?.extend()
}

const editingDropCapActualEnabled = computed(()=>{
    return editing.value?.dropCap ?? cs.config.textTagForLineDropCap
})

const editingForLine = computed(()=>{
    const forId = editing.value?.forId
    if(!forId)
        return
    return saveStore.getLineById(forId)
})

// ===== 标签样式参数（diy-style-params §5.3）：当前链上各样式可单元级设置的
// 声明并集（scope !== 'global'；同名合并，链序优先），读写 tag.tagStyleParams。
// v1 取并集不做认领过滤：给未被认领的标签设参数只是不生效，无害。
// 链取该标签自己的级联生效链（2026-11-29 级联后 forId 标签的链可能异于全局）=====
const tagParamRows = computed<{ decl: StyleParamDecl, styleId: string }[]>(() => {
    if(!editing.value)
        return []
    const active = getTagStyleForTag(editing.value)
    const styles = active instanceof TagStyleChain ? active.styles : [active]
    const rows: { decl: StyleParamDecl, styleId: string }[] = []
    const seen = new Set<string>()
    for(const s of styles){
        for(const d of s.paramDecls ?? []){
            if(d.scope === 'global' || seen.has(d.name))
                continue
            seen.add(d.name)
            rows.push({ decl: d, styleId: s.id })
        }
    }
    return rows
})
const tagParamDecls = computed(() => tagParamRows.value.map(r => r.decl))
/** 行级"来源样式/接管状态"标注（2026-12-08 diy/todo ③）：来源样式取声明样式的
 *  显示名；接管状态对本标签以运行时探针（peekTagClaim）逐样式判定，未接管的行
 *  不隐藏仅置灰（参数恒参与合并，仍可能经链顺延生效） */
const tagRowNotes = computed(() => {
    if(!editing.value)
        return {}
    return rowNotesByParamName(tagParamRows.value, tagStyleClaimNotesForTag(editing.value))
})
// 接管标注自愈（2026-12-09）：探针读沙箱录制缓存，缓存陈旧（如标签自上次主
// 画布渲染后未再渲染、录制从未覆盖当前签名）时标注会停在"判定中"——发现
// pending 即补一帧触发录制请求，到达后经 recsVersion 响应式刷新出结论；
// 渲染对同签名请求去重、到达即出结论，不会形成循环
watch(tagRowNotes, notes => {
    if(Object.values(notes).some(n => n.claim === 'pending'))
        rerenderTagParamsDebounced()
})
/** 上级层决议值（本标签未覆盖时的显示值 = 归属线 ?? 归属组 ?? 全局 ?? 声明默认，
 *  2026-11-29 参数分层） */
const tagParamFallbacks = computed<StyleParamValues>(() => {
    const out: StyleParamValues = {}
    const editingTag = editing.value
    const owners = editingTag ? resolveTagCascadeOwners(editingTag) : { line: undefined, group: undefined }
    const lowerUnitValues: StyleParamValues = { ...owners.group?.tagStyleParams, ...owners.line?.tagStyleParams }
    for(const r of tagParamRows.value)
        out[r.decl.name] = resolveStyleParams([r.decl], cs.config.tagStyleParams[r.styleId], lowerUnitValues)[r.decl.name]
    return out
})
// ===== 标签级样式链（2026-12-07 标签级链）：本标签自己的链，四级级联中
// 最高优先；编辑器直接改写 editing.tagStyleChain（换引用失效约定），
// 预览复用 describeTagStyleCascade 的 tag 目标 =====
const hasTagStyles = computed(() => (saveStore.save?.tagStyles?.length ?? 0) > 0)
const tagCascadePreview = computed(() => {
    if(!editing.value)
        return
    return describeTagStyleCascade({ kind: 'tag', tag: editing.value })
})

/** 参数改值重绘：滑块拖动事件密集，防抖（同 CarpetConfig 模式）；
 *  rerenderForParamPreview 在整帧渲染后等沙箱录制排空补一帧——激活在位时
 *  到达触发的渲染被门控挂起，不补帧则预览停在旧参数外观（2026-12-09） */
const rerenderTagParamsDebounced = debounce(rerenderForParamPreview, 500)
function setTagParam(name: string, v: StyleParamValue){
    if(!editing.value)
        return
    ;(editing.value.tagStyleParams ??= {})[name] = v
    rerenderTagParamsDebounced()
}
function unsetTagParam(name: string){
    const t = editing.value
    if(!t?.tagStyleParams)
        return
    delete t.tagStyleParams[name]
    if(Object.keys(t.tagStyleParams).length === 0)
        t.tagStyleParams = undefined
    rerenderTagParamsDebounced()
}

function ensureIconInSelection(){
    if(editing.value){
        if(!editing.value.icon || !iconStore.prefixedIcons.some(x=>x.i.id===editing.value?.icon)){
            editing.value.icon = iconStore.prefixedIcons.at(0)?.i.id ?? -1
        }
    }
}
function turnOffIcon(){
    if(editing.value && window.confirm('确认关闭该标签的图标？')){
        editing.value.icon = undefined
        editing.value.iconWidth = undefined
    }
}
watch(()=>editing.value, ()=>{
    //开销不大
    emit('changed')
}, {deep:true})

const emit = defineEmits<{
    (e:'changed'):void
}>()
defineExpose({
    startEditing
})
</script>

<template>
<SideBar ref="sidebar" @click="picker1?.closePanel();picker2?.closePanel()">
    <div v-if="editing" class="options">
        <h2>标签设置</h2>
        <div class="optionSection">
            <table class="fullWidth"><tbody>
                <tr>
                    <td>坐标</td>
                    <td class="coord">
                        <input type="number" v-model="editing.pos[0]"/><br/>
                        <input type="number" v-model="editing.pos[1]"/>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>图标</td>
                    <td>
                        <button v-if="!editing.icon" class="lite confirm" @click="ensureIconInSelection">启用图标</button>
                        <button v-else @click="turnOffIcon" class="lite confirm">关闭图标</button>
                        <div v-if="editing.icon">
                            <select v-model="prefixSelected" @change="ensureIconInSelection" class="iconSelect">
                                <option v-for="ip in iconStore.prefixes" :value="ip">{{ ip }}</option>
                            </select><br/>
                            <select v-model="editing.icon" class="iconSelect">
                                <option v-for="ic in iconStore.prefixedIcons" :value="ic.i.id">{{ ic.i.name }}</option>
                            </select>
                        </div>
                        <div v-if="editing.icon" class="iconWidth">
                            宽度<input type="number" v-model.number="editing.iconWidth" :min="10" :max="1000" :step="10"
                                placeholder="全局"/>
                            <div class="smallNote">留空使用“设置-文本标签图标”<br/>中的全局宽度（下限 10）</div>
                        </div>
                        <div v-if="!editing.icon" class="smallNote">“设置-文本标签图标”<br/>中可添加更多图标以及调整尺寸</div>
                    </td>
                </tr>
                <tr v-if="editing.forId">
                    <td>边距</td>
                    <td>
                        <div class="viewableRange">
                            <input type="range" v-model="editing.padding" :min="0" :max="5" :step="0.25"/>
                            <input type="number" v-model="editing.padding" :min="0" :max="5"/>
                            <div class="smallNote">设为0使用全局设置</div>
                            <div class="smallNote">仅对线路名称标签有效</div>
                        </div>
                    </td>
                </tr>
                <tr>
                    <td>横向<br/>锚点</td>
                    <td>
                        <select v-model="editing.anchorX">
                            <option :value="undefined">默认</option>
                            <option :value="1">左侧</option>
                            <option :value="0">中心</option>
                            <option :value="-1">右侧</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <td>纵向<br/>锚点</td>
                    <td>
                        <select v-model="editing.anchorY">
                            <option :value="undefined">默认</option>
                            <option :value="1">顶部</option>
                            <option :value="0">中心</option>
                            <option :value="-1">底部</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <td>文字<br/>对齐</td>
                    <td>
                        <select v-model="editing.textAlign">
                            <option :value="undefined">默认</option>
                            <option :value="null">跟随横向锚点</option>
                            <option :value="1">靠左</option>
                            <option :value="0">居中</option>
                            <option :value="-1">靠右</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <td>旋转</td>
                    <td>
                        <AngleInput v-model="editing.angle"/>
                        <div class="smallNote">单位：角度制</div>
                    </td>
                </tr>
                <tr v-if="editing.forId">
                    <td>宽度</td>
                    <td>
                        <div class="viewableRange">
                            <input type="range" v-model="editing.width" :min="0" :max="300" :step="5"/>
                            <input type="number" v-model="editing.width" :min="0" :step="1"/>
                            <div class="smallNote">如果短于指定宽度<br/>将会向锚点对侧拉长</div>
                            <div class="smallNote">设为0使用默认值</div>
                        </div>
                    </td>
                </tr>
                <tr v-if="editing.forId && editingForLine?.type===LineType.common">
                    <td>文字<br/>颜色</td>
                    <td>
                        <div class="selectItem">
                            <select v-model="editingForLine.tagTextColor">
                                <option :value="undefined">自动颜色</option>
                                <option :value="'black'">固定黑色</option>
                                <option :value="'white'">固定白色</option>
                            </select>
                        </div>
                        <div class="smallNote">此项是线路下所有<br/>线路名标签共享</div>
                    </td>
                </tr>
                <tr v-if="editing.forId">
                    <td :rowspan="editingDropCapActualEnabled ? 2 : 1">数字<br/>放大</td>
                    <td>
                        <select v-model="editing.dropCap">
                            <option :value="undefined">默认</option>
                            <option :value="true">开启</option>
                            <option :value="false">关闭</option>
                        </select>
                        <div class="smallNote">若字母数字+"线"结尾</div>
                        <div class="smallNote">将会无视文字对齐</div>
                    </td>
                </tr>
                <tr v-if="editing.forId && editingDropCapActualEnabled">
                    <td>
                        <button v-if="editing.dropCapLength===undefined" class="lite confirm" @click="editing.dropCapLength=1">
                            启用长度设定(当前自动)
                        </button>
                        <template v-else>
                            <button class="lite" @click="editing.dropCapLength=undefined">
                                关闭长度设定(设为自动)
                            </button>
                            <div class="viewableRange" style="margin-top: 10px;">
                                <input v-model.number="editing.dropCapLength" type="range" min="0" max="8"/>
                                <div class="smallNote">{{ editing.dropCapLength }}</div>
                            </div>
                        </template>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>白边</td>
                    <td>
                        <select v-model="editing.carpet">
                            <option :value="true">开启</option>
                            <option :value="false">关闭</option>
                            <option :value="undefined">默认</option>
                        </select>
                        <div class="smallNote">
                            标签底层的白边
                            <br/>默认跟随全局设置
                        </div>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>白边<br/>宽度</td>
                    <td>
                        <button v-if="editing.carpetWidth===undefined" class="lite"
                            @click="editing.carpetWidth=cs.config.textTagCarpetWidth">此处单独设置</button>
                        <template v-else>
                            <div class="viewableRange">
                                <input type="range" v-model.number="editing.carpetWidth" :min="0" :max="2" :step="0.1"/>
                                <input type="number" v-model.number.lazy="editing.carpetWidth" :min="0" :max="2" :step="0.1"/>
                            </div>
                            <button class="lite" @click="editing.carpetWidth=undefined">恢复跟随全局</button>
                        </template>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>白边<br/>不透<br/>明度</td>
                    <td>
                        <button v-if="editing.carpetOpacity===undefined" class="lite"
                            @click="editing.carpetOpacity=cs.config.textTagCarpetOpacity">此处单独设置</button>
                        <template v-else>
                            <div class="viewableRange">
                                <input type="range" v-model.number="editing.carpetOpacity" :min="0" :max="1" :step="0.1"/>
                                <input type="number" v-model.number.lazy="editing.carpetOpacity" :min="0" :max="1" :step="0.05"/>
                            </div>
                            <button class="lite" @click="editing.carpetOpacity=undefined">恢复跟随全局</button>
                        </template>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>不透<br/>明度</td>
                    <td>
                        <div class="viewableRange">
                            <input type="range" v-model.number="editing.opacity" :min="0.05" :max="1" :step="0.05"/>
                            <input type="number" v-model.number="editing.opacity" :min="0.05" :max="1" :step="0.05"/>
                            <div class="smallNote">需要配合“关闭白边”使用</div>
                        </div>
                    </td>
                </tr>
                <tr>
                    <td>置底</td>
                    <td>
                        <input type="checkbox" v-model="editing.sunken"/>
                        <div class="smallNote">标签将置于线路下方，用于区划名</div>
                    </td>
                </tr>
                <tr>
                    <td>层级</td>
                    <td>
                        <div class="viewableRange">
                            <input type="range" v-model.number="editing.zIndex" :min="-9" :max="9" :step="1"/>
                            <input type="number" v-model.number.lazy="editing.zIndex"/>
                            <div class="smallNote">控制标签的显示顺序<br/>高层级会盖住低层级</div>
                            <div class="smallNote">当前：{{ editing.zIndex ?? 0 }}</div>
                            <div class="smallNote" v-if="editing.sunken">“置底”的标签仍整体<br/>位于线路下方</div>
                        </div>
                    </td>
                </tr>
                <tr>
                    <td>拼音<br/>转换</td>
                    <td>
                        <select v-model="editing.pinyinConvertPreset">
                            <option :value="undefined">跟随存档默认</option>
                            <option :value="null">不转换</option>
                            <option v-if="pinyinPresetRefStale" :value="editing.pinyinConvertPreset">预设已失效</option>
                            <option v-for="p in cs.config.pinyinConvertPresets" :key="p.name" :value="p.name">{{ p.name }}</option>
                        </select>
                        <div class="smallNote">此项决定本标签的副文本<br/>用哪份设置做拼音转换</div>
                    </td>
                </tr>
                <tr v-if="editing.forId">
                    <td colspan="2" class="smallNote">
                        以上设置部分可在“设置”侧栏<br/>
                        定义全局默认值
                    </td>
                </tr>
            </tbody></table>
        </div>
        <h2>主文字样式</h2>
        <div class="optionSection">
            <table class="fullWidth"><tbody>
                <tr v-if="!editing.forId">
                    <td>颜色</td>
                    <td class="colorPickerTd" v-if="editing.textOp">
                        <AuColorPicker ref="picker1" v-model="editing.textOp.color" :pos="-120"
                            @done="emit('changed')"
                            :panel-click-stop-propagation="true" :entry-respond-delay="1">
                        </AuColorPicker>
                    </td>
                </tr>
                <tr>
                    <td>大小</td>
                    <td>
                        <div class="viewableRange" v-if="editing.textOp">
                            <input type="range" v-model="editing.textOp.size" :min="0" :max="5" :step="0.05"/>
                            <input type="number" v-model="editing.textOp.size" :min="0" :max="16" :step="0.05"/>
                            <div class="smallNote">设为0使用全局设置</div>
                        </div>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>字体</td>
                    <td v-if="editing.textOp">
                        <FontInput :allow-undefined="true"
                            v-model="editing.textOp.font"
                            v-model:font-style="editing.textOp.style"
                            v-model:font-weight="editing.textOp.weight"
                            ></FontInput>
                    </td>
                </tr>
            </tbody></table>
        </div>
        <h2>副文字样式</h2>        <div class="optionSection">
            <table class="fullWidth"><tbody>
                <tr v-if="!editing.forId">
                    <td>颜色</td>
                    <td class="colorPickerTd" v-if="editing.textSOp">
                        <AuColorPicker ref="picker2" v-model="editing.textSOp.color" :pos="-120"
                            @done="emit('changed')"
                            :panel-click-stop-propagation="true" :entry-respond-delay="1">
                        </AuColorPicker>
                    </td>
                </tr>
                <tr>
                    <td>大小</td>
                    <td>
                        <div class="viewableRange" v-if="editing.textSOp">
                            <input type="range" v-model="editing.textSOp.size" :min="0" :max="5" :step="0.05"/>
                            <input type="number" v-model="editing.textSOp.size" :min="0" :max="16" :step="0.05"/>
                            <div class="smallNote">设为0使用全局设置</div>
                        </div>
                    </td>
                </tr>
                <tr v-if="!editing.forId">
                    <td>字体</td>
                    <td v-if="editing.textSOp">
                        <FontInput :allow-undefined="true"
                            v-model="editing.textSOp.font"
                            v-model:font-style="editing.textSOp.style"
                            v-model:font-weight="editing.textSOp.weight"
                            ></FontInput>
                    </td>
                </tr>
            </tbody></table>
        </div>
        <h2>标签样式</h2>
        <div class="optionSection">
            <TagStyleChainEditor :target="editing" />
            <template v-if="hasTagStyles">
                <div class="smallNote" style="text-align: center;">
                    仅对本标签生效，优先于线路/线路组/全局链<br/>未设置时顺延给下级
                </div>
                <TagStyleCascadePreview v-if="tagCascadePreview" :preview="tagCascadePreview" />
            </template>
        </div>
        <template v-if="tagParamRows.length > 0">
            <h2>标签样式参数</h2>
            <div class="optionSection">
                <StyleParamsForm
                    :decls="tagParamDecls"
                    :values="editing.tagStyleParams"
                    :fallbacks="tagParamFallbacks"
                    :row-notes="tagRowNotes"
                    fallback-label="跟随上级"
                    @set="setTagParam"
                    @unset="unsetTagParam" />
                <div class="smallNote" style="text-align: center;">
                    此处设置仅影响本标签，覆盖上级（线路/线路组）<br/>与全局参数值；未接管的样式（置灰行）设置后不生效
                </div>
            </div>
        </template>
    </div>
    <div class="smallNote" style="text-align: center;"><b>
        提示：右键点击文本标签可直接打开本菜单
    </b></div>
</SideBar>
</template>

<style scoped lang="scss">
.iconSelect{
    min-width: 100px;
    max-width: 170px;
}
.iconWidth{
    input{
        width: 100px;
    }
}
</style>