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
import { storeToRefs } from 'pinia';
import ConfigSection from './shared/ConfigSection.vue';
import StaStyleChainEditor from './shared/StaStyleChainEditor.vue';
import StaStyleCascadePreview from './shared/StaStyleCascadePreview.vue';
import StaStyleUnitParamsEditor from './shared/StaStyleUnitParamsEditor.vue';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { computed, reactive, onMounted, ref } from 'vue';
import { usePreventLeavingUnsavedStore } from 'aarc-core/utils/eventUtils/preventLeavingUnsaved';
import { LineGroup, LineType } from 'aarc-core/models/save';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { describeStaStyleCascade, staStyleLeveledParamDecls, staStyleNameOf, staStyleParamFallbacksOf } from 'aarc-core/models/cvs/staStyle/cascadeDescribe';
import { defaultLineGroupOf } from 'aarc-core/models/cvs/staStyle/defaultGroup';
import TagStyleChainEditor from './shared/TagStyleChainEditor.vue';
import TagStyleCascadePreview from './shared/TagStyleCascadePreview.vue';
import { describeTagStyleCascade, tagStyleLeveledParamDecls, tagStyleNameOf, tagStyleParamFallbacksOf } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe';
import { nameOnlyRowNotes } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';

const saveStore = useSaveStore();
const { save } = storeToRefs(saveStore);
const envStore = useEnvStore()
const cs = useConfigStore()
const { preventLeaving } = usePreventLeavingUnsavedStore() //无需rerender的地方需要手动调用“阻止未保存离开”
onMounted(()=>{
    if(save.value && !save.value?.lineGroups) {
        save.value.lineGroups = [];
    }
})
//上移只与save.lineGroups内同类型的上一个组交换，
//保证线路组/地形组两个分区各自的顺序独立稳定；调序确认也按分区各自进行
const orderChangedCommon = ref(false)
const orderChangedTerrain = ref(false)
function moveUp(g: LineGroup) {
    const groups = save.value?.lineGroups
    if(!groups)
        return
    const idx = groups.indexOf(g)
    if(idx < 0)
        return
    for(let i = idx - 1; i >= 0; i--){
        if(groups[i].lineType === g.lineType){
            groups.splice(idx, 1)
            groups.splice(i, 0, g)
            preventLeaving()
            saveStore.ensureLinesOrdered()
            if(g.lineType === LineType.terrain)
                orderChangedTerrain.value = true
            else
                orderChangedCommon.value = true
            return
        }
    }
}
function remove(g: LineGroup) {
    const groups = save.value?.lineGroups
    if(!groups)
        return
    const idx = groups.indexOf(g)
    if(idx < 0)
        return
    const name = g.name ?? '无名';
    if(window.confirm(`确定删除线路组<${name}>`)){
        groups.splice(idx, 1);
        preventLeaving()
    }
}

//展示分组列表：线路与地形完全分离成两个分区，各自的列表/新增互不相干；
//默认分组（未指派组的线路所属，样式设置存 config.lineGroupDefault）固定置于
//线路分区顶部，不可改名/调序/删除
interface DisplayGroup {
    group: LineGroup
    isDefault: boolean
}
const defaultGroup = computed(() => defaultLineGroupOf(cs.config.lineGroupDefault))
const commonGroups = computed<DisplayGroup[]>(() => {
    const list: DisplayGroup[] = []
    if(defaultGroup.value)
        list.push({ group: defaultGroup.value, isDefault: true })
    for(const g of save.value?.lineGroups ?? [])
        if(g.lineType === LineType.common)
            list.push({ group: g, isDefault: false })
    return list
})
const terrainGroups = computed<DisplayGroup[]>(() =>
    (save.value?.lineGroups ?? [])
        .filter(g => g.lineType === LineType.terrain)
        .map(g => ({ group: g, isDefault: false })))

//线路组级车站样式链（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.2）：
//每组可展开"车站样式"区块——本级链编辑器 + 优先级输入 + 级联预览（本级 → 全局 → 兜底）
//默认分组（2026-11-11）经 defaultGroup.ts 包装复用同一套编辑器与决议管线
const styleExpanded = reactive<Record<number, boolean>>({})
function toggleStyleExpanded(g: LineGroup){
    styleExpanded[g.id] = !styleExpanded[g.id]
}
function groupCascadePreview(g: LineGroup){
    return describeStaStyleCascade({ kind: 'group', group: g })
}
//存档无可用的自定义车站样式时，组级车站样式区块只显示引导文案（2026-11-13）
const hasStaStyles = computed(()=> (save.value?.staStyles?.length ?? 0) > 0)
//线路组级文字标签样式链（2026-11-29，标签样式级联）：每组可展开"标签样式"
//区块——本级链编辑器 + 级联预览（本级 → 全局 → 兜底）；仅对 forId 线路属于
//本组的标签生效；默认分组经 defaultGroup.ts 包装复用同一套编辑器与决议管线
const tagStyleExpanded = reactive<Record<number, boolean>>({})
function toggleTagStyleExpanded(g: LineGroup){
    tagStyleExpanded[g.id] = !tagStyleExpanded[g.id]
}
function groupTagCascadePreview(g: LineGroup){
    return describeTagStyleCascade({ kind: 'group', group: g })
}
const hasTagStyles = computed(()=> (save.value?.tagStyles?.length ?? 0) > 0)
//线路组级文字标签样式参数（2026-11-29，参数分层）：声明并集取本组链 → 全局链；
//fallback = 全局 ?? 声明默认（组级值在决议中压过全局）
function groupTagParamRows(g: LineGroup){
    return tagStyleLeveledParamDecls([g.tagStyleChain, cs.config.tagStyleChain])
}
function groupTagParamFallbacks(g: LineGroup){
    return tagStyleParamFallbacksOf(groupTagParamRows(g), undefined)
}
//行级"来源样式"标注（2026-12-08 diy/todo ③）：组级面板无单一单元实例可探针，
//只标注参数由哪个样式声明；接管状态逐单元判定，见各点/标签面板
function groupTagRowNotes(g: LineGroup){
    return nameOnlyRowNotes(groupTagParamRows(g), tagStyleNameOf)
}
//线路组级车站样式参数（2026-11-10，leveled-chains.md §9.4 UI 落地）：
//声明并集取本组链 → 全局链；fallback = 全局 ?? 声明默认
function groupStaParamRows(g: LineGroup){
    return staStyleLeveledParamDecls([g.staStyleChain, cs.config.staStyleChain])
}
function groupStaParamFallbacks(g: LineGroup){
    return staStyleParamFallbacksOf(groupStaParamRows(g), undefined)
}
function groupStaRowNotes(g: LineGroup){
    return nameOnlyRowNotes(groupStaParamRows(g), staStyleNameOf)
}
function commitStaStylePriority(g: LineGroup, e: Event){
    const v = (e.target as HTMLInputElement).value
    const n = v === '' ? NaN : Number(v)
    g.staStylePriority = (typeof n === 'number' && !isNaN(n)) ? n : undefined
    envStore.rerender()
}

//新增：每个分区各自的"新增"按钮，点击才展开新增卡片
const creatingCommon = ref(false)
const creatingTerrain = ref(false)
const creatingCommonName = ref<string>()
const creatingTerrainName = ref<string>()
function doCreate(type: LineType, nameRef: typeof creatingCommonName) {
    if(!nameRef.value)
        return false;
    const newId = saveStore.getNewId()
    save.value?.lineGroups?.push({
        id: newId,
        name: nameRef.value,
        lineType: type,
    })
    nameRef.value = undefined;
    preventLeaving()
    return true
}
function createCommon() {
    if(doCreate(LineType.common, creatingCommonName))
        creatingCommon.value = false
}
function createTerrain() {
    if(doCreate(LineType.terrain, creatingTerrainName))
        creatingTerrain.value = false
}
</script>

<template>
<ConfigSection :title="'线路组'">
    <div class="lgList" v-if="save?.lineGroups">
        <div class="subTitle">线路</div>
        <div v-for="d in commonGroups" :key="d.group.id" class="lgCard" :class="{ default: d.isDefault }">
            <div class="lgRow">
                <span v-if="d.isDefault" class="lgName defaultName">默认分组</span>
                <input v-else v-model="d.group.name" placeholder="未命名组"/>
                <div class="lgBtns">
                    <button @click="toggleStyleExpanded(d.group)" class="lite">
                        {{ styleExpanded[d.group.id] ? '收起样式' : '车站样式' }}
                    </button>
                    <button @click="toggleTagStyleExpanded(d.group)" class="lite">
                        {{ tagStyleExpanded[d.group.id] ? '收起标签样式' : '标签样式' }}
                    </button>
                    <template v-if="!d.isDefault">
                        <button @click="moveUp(d.group)" class="lite">上移</button>
                        <button @click="remove(d.group)" class="lite">删</button>
                    </template>
                </div>
            </div>
            <div v-if="d.isDefault" class="smallNote">未指派组的线路属于默认分组</div>
            <div v-if="styleExpanded[d.group.id]" class="staStyleChainCell">
                <div class="groupStyleTitle">「{{ d.isDefault ? '默认分组' : (d.group.name || '未命名组') }}」的车站样式</div>
                <StaStyleChainEditor :target="d.group">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="groupStaParamRows(d.group).length > 0"
                            :target="d.group"
                            :rows="groupStaParamRows(d.group)"
                            :fallbacks="groupStaParamFallbacks(d.group)"
                            :row-notes="groupStaRowNotes(d.group)"
                            fallback-label="跟随全局"
                            level-label="本线路组" />
                    </template>
                </StaStyleChainEditor>
                <template v-if="hasStaStyles">
                    <div class="staPriorityRow">
                        <span>优先级</span>
                        <input type="number" :value="d.group.staStylePriority" placeholder="0"
                            @change="commitStaStylePriority(d.group, $event)"/>
                    </div>
                    <div class="smallNote">
                        同站线路分属多个组且都设了样式时<br/>优先级值大的组接管；并列时默认分组垫底
                    </div>
                    <StaStyleCascadePreview :preview="groupCascadePreview(d.group)" />
                </template>
            </div>
            <div v-if="tagStyleExpanded[d.group.id]" class="staStyleChainCell">
                <div class="groupStyleTitle">「{{ d.isDefault ? '默认分组' : (d.group.name || '未命名组') }}」的标签样式</div>
                <TagStyleChainEditor :target="d.group">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="groupTagParamRows(d.group).length > 0"
                            :target="d.group"
                            field="tagStyleParams"
                            :rows="groupTagParamRows(d.group)"
                            :fallbacks="groupTagParamFallbacks(d.group)"
                            :row-notes="groupTagRowNotes(d.group)"
                            fallback-label="跟随全局"
                            level-label="本线路组" />
                    </template>
                </TagStyleChainEditor>
                <template v-if="hasTagStyles">
                    <div class="smallNote">
                        仅对 forId 线路属于本组的标签生效<br/>未设置时顺延给全局
                    </div>
                    <TagStyleCascadePreview :preview="groupTagCascadePreview(d.group)" />
                </template>
            </div>
        </div>
        <button class="lite addBtn" @click="creatingCommon = !creatingCommon">
            {{ creatingCommon ? '收起' : '＋新增线路组' }}
        </button>
        <div v-if="creatingCommon" class="lgCard creating">
            <div class="lgRow">
                <input v-model="creatingCommonName" placeholder="新建分组名"/>
                <div class="lgBtns">
                    <button @click="createCommon" class="lite">新建</button>
                </div>
            </div>
        </div>
        <div v-if="orderChangedCommon" class="orderConfirmRow">
            <button class="ok" @click="envStore.rerender();orderChangedCommon=false">确认调序</button>
        </div>

        <div class="subTitle">地形</div>
        <div v-for="d in terrainGroups" :key="d.group.id" class="lgCard">
            <div class="lgRow">
                <input v-model="d.group.name" placeholder="未命名组"/>
                <div class="lgBtns">
                    <button @click="toggleStyleExpanded(d.group)" class="lite">
                        {{ styleExpanded[d.group.id] ? '收起样式' : '车站样式' }}
                    </button>
                    <button @click="toggleTagStyleExpanded(d.group)" class="lite">
                        {{ tagStyleExpanded[d.group.id] ? '收起标签样式' : '标签样式' }}
                    </button>
                    <button @click="moveUp(d.group)" class="lite">上移</button>
                    <button @click="remove(d.group)" class="lite">删</button>
                </div>
            </div>
            <div v-if="styleExpanded[d.group.id]" class="staStyleChainCell">
                <div class="groupStyleTitle">「{{ d.group.name || '未命名组' }}」的车站样式</div>
                <StaStyleChainEditor :target="d.group">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="groupStaParamRows(d.group).length > 0"
                            :target="d.group"
                            :rows="groupStaParamRows(d.group)"
                            :fallbacks="groupStaParamFallbacks(d.group)"
                            :row-notes="groupStaRowNotes(d.group)"
                            fallback-label="跟随全局"
                            level-label="本线路组" />
                    </template>
                </StaStyleChainEditor>
                <template v-if="hasStaStyles">
                    <div class="staPriorityRow">
                        <span>优先级</span>
                        <input type="number" :value="d.group.staStylePriority" placeholder="0"
                            @change="commitStaStylePriority(d.group, $event)"/>
                    </div>
                    <div class="smallNote">
                        同站线路分属多个组且都设了样式时<br/>优先级值大的组接管
                    </div>
                    <StaStyleCascadePreview :preview="groupCascadePreview(d.group)" />
                </template>
            </div>
            <div v-if="tagStyleExpanded[d.group.id]" class="staStyleChainCell">
                <div class="groupStyleTitle">「{{ d.group.name || '未命名组' }}」的标签样式</div>
                <TagStyleChainEditor :target="d.group">
                    <template #beforeAdd>
                        <StaStyleUnitParamsEditor v-if="groupTagParamRows(d.group).length > 0"
                            :target="d.group"
                            field="tagStyleParams"
                            :rows="groupTagParamRows(d.group)"
                            :fallbacks="groupTagParamFallbacks(d.group)"
                            :row-notes="groupTagRowNotes(d.group)"
                            fallback-label="跟随全局"
                            level-label="本线路组" />
                    </template>
                </TagStyleChainEditor>
                <template v-if="hasTagStyles">
                    <div class="smallNote">
                        仅对 forId 线路属于本组的标签生效<br/>未设置时顺延给全局
                    </div>
                    <TagStyleCascadePreview :preview="groupTagCascadePreview(d.group)" />
                </template>
            </div>
        </div>
        <button class="lite addBtn" @click="creatingTerrain = !creatingTerrain">
            {{ creatingTerrain ? '收起' : '＋新增地形组' }}
        </button>
        <div v-if="creatingTerrain" class="lgCard creating">
            <div class="lgRow">
                <input v-model="creatingTerrainName" placeholder="新建分组名"/>
                <div class="lgBtns">
                    <button @click="createTerrain" class="lite">新建</button>
                </div>
            </div>
        </div>
        <div v-if="orderChangedTerrain" class="orderConfirmRow">
            <button class="ok" @click="envStore.rerender();orderChangedTerrain=false">确认调序</button>
        </div>

        <div class="smallNote bottomNote">
            线路组删除后，该组内的线路将被移至默认分组
        </div>
    </div>
</ConfigSection>
</template>

<style scoped lang="scss">
.lgList{
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 0px;
}
.subTitle{
    font-size: 13px;
    font-weight: bold;
    color: #666;
    padding-top: 4px;
    border-top: 1px dashed #ccc;
    &:first-child{
        border-top: none;
        padding-top: 0;
    }
}
.lgCard{
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 8px;
    background-color: #efefef;
    &.default{
        background-color: #e7ecf5;
    }
}
.lgRow{
    display: flex;
    align-items: center;
    gap: 6px;
    input{
        flex-grow: 1;
        min-width: 0;
        margin: 0;
    }
    .lgName{
        flex-grow: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
    }
    .defaultName{
        color: #557;
        font-weight: bold;
    }
    .lgBtns{
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 5px;
        button{
            font-size: 13px;
        }
    }
}
.addBtn{
    align-self: center;
    font-size: 13px;
    color: cornflowerblue;
}
.orderConfirmRow{
    text-align: center;
}
.bottomNote{
    text-align: center;
}
.staStyleChainCell{
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 4px 2px 2px;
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
</style>
