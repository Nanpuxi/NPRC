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
import { ControlPoint, ControlPointRunningDir, ControlPointSta, PtTurnRadiusEntry } from 'aarc-core/models/save';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useNameEditStore } from 'aarc-core/models/stores/nameEditStore';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { Line } from 'aarc-core/models/save';
import { useColorProcStore } from "aarc-core/models/stores/utils/colorProcStore";
import { indicesInArrayByPred } from 'aarc-core/utils/lang/indicesInArray';
import { isRing } from 'aarc-core/utils/lineUtils/isRing';
import { isRingByFormalPts } from 'aarc-core/utils/lineUtils/isRing';
import { formalize } from 'aarc-core/utils/lineUtils/formalize';
import { canvasDirectionOf, canvasDirectionOrder, CanvasDirection } from 'aarc-core/utils/coordUtils/coordDirectionLabel';
import { resolveRunningDirection } from 'aarc-core/utils/ptUtils/runningDirection';
import { collectPointInfo } from 'aarc-core/models/cvs/staStyle/collect';
import { StaStyleChain } from 'aarc-core/models/cvs/staStyle/chain';
import { getStaStyleForPoint } from 'aarc-core/models/cvs/staStyle/cascadeRuntime';
import { isStaNameSuppressedByStyle } from 'aarc-core/models/cvs/staStyle/cascadeRuntime';
import { getStaStyleParamsOwnerGroup, getStaStyleParamsOwnerLine } from 'aarc-core/models/cvs/staStyle/owner';
import { resolveStyleParams, StyleParamDecl, StyleParamValue, StyleParamValues } from 'aarc-core/models/cvs/recordCanvas/params';
import { isSameCoord } from 'aarc-core/utils/sgn';
import { Coord } from 'aarc-core/models/coord';
import AngleInput from '../shared/AngleInput.vue';
import ScaleInput from '../shared/ScaleInput.vue';
import { useNamePosMemoryStore } from 'aarc-core/models/stores/utils/namePosMemoryStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { AuColorPicker } from '@aurouscia/au-color-picker';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { suspendSelectionPropSync } from 'aarc-core/models/stores/utils/selectionPropSync';
import { debounce } from 'aarc-core/utils/lang/debounce';
import { rerenderForParamPreview } from 'aarc-core/models/cvs/sandboxParamPreview';
import { useStaClusterStore } from 'aarc-core/models/stores/saveDerived/staClusterStore';
import StyleParamsForm from '../configs/shared/StyleParamsForm.vue';
import StaStyleChainEditor from '../configs/shared/StaStyleChainEditor.vue';
import StaStyleCascadePreview from '../configs/shared/StaStyleCascadePreview.vue';
import { describeStaStyleCascade, staStyleClaimNotesForPoint } from 'aarc-core/models/cvs/staStyle/cascadeDescribe';
import { rowNotesByParamName } from 'aarc-core/models/cvs/recordCanvas/paramRowNotes';

const sidebar = useTemplateRef('sidebar')
const pCarpet = useTemplateRef('pCarpet')
const nameEditStore = useNameEditStore()
const saveStore = useSaveStore()
const envStore = useEnvStore()
const colorProcStore = useColorProcStore()
const cs = useConfigStore()

const editing = ref<ControlPoint>()
const pinyinPresetRefStale = computed(()=>{
    const ref = editing.value?.pinyinConvertPreset
    return typeof ref === 'string' && !cs.config.pinyinConvertPresets.some(p=>p.name===ref)
})
const showLineSplitMenu = ref(false)
const splittableLinesHere = ref<Line[]>([])
const showLineMergeMenu = ref(false)
const mergeableLinesHere = ref<Line[]>([])
const canMergeLinesHere = computed<boolean>(()=>mergeableLinesHere.value.length>1)
const mergingLine1Id = ref<number>(0)
const mergingLine2Id = ref<number>(0)

function startEditing(pt: ControlPoint) {
    editing.value = pt
    //补默认值不是用户编辑：挂起多选同步，避免初始化写入传播给选区
    //无站名类型（地形等）的点不需要站名默认值
    if(!saveStore.isPtNoSta(editing.value.id)){
        const resumeSync = suspendSelectionPropSync()
        try{
            if(editing.value.nameSize===undefined)
                editing.value.nameSize = 0
            if(editing.value.nameSSize===undefined)
                editing.value.nameSSize = 0
            if(editing.value.nameP===undefined)
                editing.value.nameP = nameEditStore.optimizedNamePos(editing.value.id)
        }
        finally{
            resumeSync()
        }
    }
    showLineSplitMenu.value = false
    showLineMergeMenu.value = false
    initSplittableLines()
    initMergeableLines()
    sidebar.value?.extend()
}
function initSplittableLines() {
    if(editing.value){
        splittableLinesHere.value = saveStore
            .getLinesByPt(editing.value.id)
            .filter(x => {
                if (isOrCloseToTerminal(x))
                    return false;
                const idxs = indicesInArrayByPred(x.pts, (ptId => ptId === editing.value?.id))
                return idxs.length === 1
            })
    }
}
function initMergeableLines() {
    if(editing.value){
        //初始化一下能合并的线路（就是在这个站是端点的）
        mergeableLinesHere.value = saveStore
            .getLinesByPt(editing.value.id)
            .filter(x => {
                if(!isTerminal(x))
                    return false //此处不是端点：排除
                if(isRing(x))
                    return false //此处是环线端点：排除
                return true //其他情况（是端点而且不是环线）：加入
            })
        mergingLine1Id.value = 0
        mergingLine2Id.value = 0
    }
}

//终点站和接近终点站的站不应该显示拆分
function isOrCloseToTerminal(line:Line): boolean{
    if(!editing.value)
        return false
    if(isTerminal(line))
        return true
    const pt = editing.value.id
    const pt1 = line.pts.at(1)
    const ptLastBut1 = line.pts.at(-2)
    return pt == pt1 || pt == ptLastBut1
}
function isTerminal(line:Line): boolean{
    if(!editing.value)
        return false
    const pt = editing.value.id
    const pt0 = line.pts.at(0)
    const ptLast = line.pts.at(-1)
    return pt == pt0 || pt == ptLast
}
function splitLineByThisPt(lineId:number, lineName:string){
    if(!editing.value){
        return
    }
    if(!window.confirm(`确认以本点为界拆分【${lineName}】？`)){
        return
    }
    envStore.splitLineByPt(lineId, editing.value.id)
    initSplittableLines() //完成后立即更新可拆分的线路
}
function mergeLinesByThisPt(){
    const line1Id = mergingLine1Id.value
    const line2Id = mergingLine2Id.value
    if(!editing.value || !saveStore.save || !line1Id || !line2Id)
        return
    if (line1Id == line2Id){
        window.alert('不能把线路和自己合并！')
        return
    }
    let line1 = saveStore.save.lines.find(x=>x.id==line1Id)
    let line2 = saveStore.save.lines.find(x=>x.id==line2Id)
    if(!line1 || !line2)
        return
    if(!window.confirm(`确认删除【${line2.name}】并将其站点合并到【${line1.name}】？`)){
        return
    }
    envStore.mergeLinesByPt(line1Id, line2Id, editing.value.id)
    initMergeableLines() //完成后立即更新可合并的线路
}

const isLineTypeWithoutSta = computed<boolean>(()=>{
    if(!editing.value)
        return false
    const relatedLines = saveStore.getLinesByPt(editing.value.id)
    const relatedLineTypes = relatedLines.map(line=>line.type)
    return saveStore.isLineTypeWithoutSta(relatedLineTypes)
})
//本站站名是否被当前车站样式抑制（meta.noStaName）：导出时不渲染，
//编辑器内以低不透明度渲染（见 staNameCvsWorker 的 suppressedNameAlpha），顶部提示用户
const staNameSuppressedByStyle = computed<boolean>(()=>{
    const pt = editing.value
    if(!pt || isLineTypeWithoutSta.value)
        return false
    return isStaNameSuppressedByStyle(pt)
})
//点级车站样式链（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.2）：
//本点链编辑器 + 级联预览（含传染感染态与线路级候选），预览为纯数据驱动
const staCascadePreview = computed(()=>{
    const pt = editing.value
    if(!pt || pt.sta !== ControlPointSta.sta || isLineTypeWithoutSta.value)
        return undefined
    return describeStaStyleCascade({ kind: 'point', pt })
})
//存档无可用的自定义车站样式时，车站样式区块只显示引导文案（2026-11-13）
const hasStaStyles = computed(()=> (saveStore.save?.staStyles?.length ?? 0) > 0)
const runningDirRows = computed(()=>{
    const pt = editing.value
    if(!pt)
        return []
    const infos = collectPointInfo(pt).relatedLines
    const multiLine = infos.length > 1
    return infos.map(info => {
        const line = saveStore.getLineById(info.id)
        const forwardDir = resolveRunningDirection(info.tangent, ControlPointRunningDir.forward)
        const reverseDir = resolveRunningDirection(info.tangent, ControlPointRunningDir.reverse)
        const forward = forwardDir ? canvasDirectionOf(forwardDir[0], forwardDir[1]) : undefined
        const reverse = reverseDir ? canvasDirectionOf(reverseDir[0], reverseDir[1]) : undefined
        return {
            lineId: info.id,
            lineName: multiLine ? (line?.name || '未命名线路') : undefined,
            lineColor: multiLine ? line?.color : undefined,
            forwardLabel: forward ? `正（${forward}）` : '正',
            reverseLabel: reverse ? `反（${reverse}）` : '反'
        }
    })
})
function runningDirValue(lineId:number){
    return editing.value?.runningDirPerLine?.[lineId] ?? ControlPointRunningDir.none
}
function setRunningDir(lineId:number, value:ControlPointRunningDir){
    const pt = editing.value
    if(!pt)
        return
    if(value === ControlPointRunningDir.none){
        const rec = pt.runningDirPerLine
        if(rec){
            delete rec[lineId]
            if(Object.keys(rec).length === 0)
                pt.runningDirPerLine = undefined
        }
        return
    }
    if(!pt.runningDirPerLine)
        pt.runningDirPerLine = {}
    pt.runningDirPerLine[lineId] = value
}
function runningDirInputVal(e:Event){
    return Number((e.target as HTMLSelectElement).value) as ControlPointRunningDir
}

//车站编号按线路配置：输入框 trim 后为空 = 删除该线路编号（记录空时置回 undefined）
const staNumberRows = computed(()=>{
    const pt = editing.value
    if(!pt)
        return []
    const lines = saveStore.getLinesByPt(pt.id)
    const multiLine = lines.length > 1
    return lines.map(line => ({
        lineId: line.id,
        lineName: multiLine ? (line.name || '未命名线路') : undefined,
        lineColor: multiLine ? line.color : undefined
    }))
})
function staNumberValue(lineId:number){
    return editing.value?.staNumberPerLine?.[lineId] ?? ''
}
function commitStaNumber(lineId:number, e:Event){
    const pt = editing.value
    if(!pt)
        return
    const v = (e.target as HTMLInputElement).value.trim()
    if(!v){
        const rec = pt.staNumberPerLine
        if(rec){
            delete rec[lineId]
            if(Object.keys(rec).length === 0)
                pt.staNumberPerLine = undefined
        }
    }
    else
        pt.staNumberPerLine = { ...pt.staNumberPerLine, [lineId]: v }
    envStore.movedPoint = true
}
//"自动生成时，跳过本站"（按线路）：勾选记录 true，取消删除该线路条目
function staNumberSkipValue(lineId:number){
    return !!editing.value?.staNumberSkipPerLine?.[lineId]
}
function commitStaNumberSkip(lineId:number, e:Event){
    const pt = editing.value
    if(!pt)
        return
    if((e.target as HTMLInputElement).checked){
        pt.staNumberSkipPerLine = { ...pt.staNumberSkipPerLine, [lineId]: true }
    }
    else{
        const rec = pt.staNumberSkipPerLine
        if(rec){
            delete rec[lineId]
            if(Object.keys(rec).length === 0)
                pt.staNumberSkipPerLine = undefined
        }
    }
    envStore.movedPoint = true
}

const namePosMemoryStore = useNamePosMemoryStore()
const { showPop } = useUniqueComponentsStore()
const hasNamePosMemory = computed(()=>namePosMemoryStore.hasMem)
function writeNamePosMemory(){
    if(!editing.value)
        return
    const overwriting = namePosMemoryStore.hasMem
    namePosMemoryStore.write(editing.value)
    showPop(overwriting ? '已覆盖记忆' : '已写入记忆', 'success')
}
function useNamePosMemory(){
    if(!editing.value)
        return
    namePosMemoryStore.apply(editing.value)
    showPop('已应用记忆', 'success')
}
function clearNamePosMemoryClick(){
    namePosMemoryStore.clear()
    showPop('已清空记忆', 'success')
}

function customizeCarpet(){
    if(editing.value)
        editing.value.nameCarpet = {}
}
function resetCarpet(){
    if(!editing.value)
        return
    if(!window.confirm('确定要恢复全局值吗？这会丢弃本点的基底设置'))
        return
    editing.value.nameCarpet = undefined
}
function customizeCarpetColor(){
    if(editing.value?.nameCarpet)
        editing.value.nameCarpet.color = '#ffffff'
}
//站名局部缩放：四值均未设置时收起为“自定义”按钮；点“自定义”立即填入主站名 1,1
const hasMainScale = computed<boolean>(()=>{
    const e = editing.value
    return !!e && (e.nameScaleX!==undefined || e.nameScaleY!==undefined)
})
const hasSubScale = computed<boolean>(()=>{
    const e = editing.value
    return !!e && (e.nameSScaleX!==undefined || e.nameSScaleY!==undefined)
})
const hasNameScale = computed<boolean>(()=>hasMainScale.value || hasSubScale.value)
function customizeNameScale(){
    if(!editing.value)
        return
    //点击“自定义”是用户主动编辑：填入主站名 1,1，副站名保持“单独设置”按钮
    editing.value.nameScaleX = 1
    editing.value.nameScaleY = 1
}
function setSubScaleX(){
    if(editing.value)
        editing.value.nameSScaleX = 1
}
function setSubScaleY(){
    if(editing.value)
        editing.value.nameSScaleY = 1
}
function resetNameScale(){
    if(!editing.value)
        return
    if(!window.confirm('确定要清除缩放吗？这会丢弃本点的四个缩放值，恢复为不缩放'))
        return
    editing.value.nameScaleX = undefined
    editing.value.nameScaleY = undefined
    editing.value.nameSScaleX = undefined
    editing.value.nameSScaleY = undefined
}
function clearSubScaleX(){
    if(!window.confirm('是否清除此项，改为跟随主文本？'))
        return
    if(editing.value)
        editing.value.nameSScaleX = undefined
}
function clearSubScaleY(){
    if(!window.confirm('是否清除此项，改为跟随主文本？'))
        return
    if(editing.value)
        editing.value.nameSScaleY = undefined
}
function resetCarpetColor(){
    if(editing.value?.nameCarpet)
        editing.value.nameCarpet.color = undefined
}
function normalizeCarpetNumber(key:'width'|'opacity'){
    const carpet = editing.value?.nameCarpet
    if(!carpet)
        return
    const v = carpet[key]
    if(typeof v !== 'number' || isNaN(v))
        carpet[key] = undefined
}
//转角半径按点按线路配置：清空/非法值归一为 undefined（跟随全局）；输入框范围 0~1000
type TurnRadiusSlot = 'corner'|'segHead'|'segTail'
type TurnRadiusDir = CanvasDirection
const turnRadiusDirOrder = canvasDirectionOrder
const turnRadiusDirOf = canvasDirectionOf
interface TurnRadiusRow {
    lineId: number
    slot: TurnRadiusSlot
    label: string
    /** 属于多条线路时的线路名（无名称已填充为“未命名线路”）；单线路为 undefined，不显示 */
    lineName?: string
    /** 线路颜色（跟随线路名字体色） */
    lineColor?: string
    /** “自定义”初始值：该拐角当前生效的半径（含相邻配置 min 与全局折算，不含钳制）；无拐角（端点）时为 undefined */
    initValue?: number
    /** 单衍生拐点段的对侧控制点：本行 slot 与对侧点的 rivalSlot 作用于同一拐点，渲染时取较小值 */
    rivalPtId?: number
    rivalSlot?: TurnRadiusSlot
}
const turnRadiusMax = 1000
function ensureTurnRadiusEntry(lineId:number):PtTurnRadiusEntry|undefined{
    const pt = editing.value
    if(!pt)
        return undefined
    if(!pt.turnRadiusPerLine)
        pt.turnRadiusPerLine = {}
    if(!pt.turnRadiusPerLine[lineId])
        pt.turnRadiusPerLine[lineId] = {}
    return pt.turnRadiusPerLine[lineId]
}
function turnRadiusValue(lineId:number, slot:TurnRadiusSlot):number|undefined{
    return editing.value?.turnRadiusPerLine?.[lineId]?.[slot]
}
function normalizeTurnRadius(lineId:number, slot:TurnRadiusSlot){
    const v = turnRadiusValue(lineId, slot)
    if(v === undefined)
        return
    const entry = ensureTurnRadiusEntry(lineId)
    if(!entry)
        return
    if(typeof v !== 'number' || isNaN(v))
        entry[slot] = undefined
    else if(v < 0)
        entry[slot] = 0
    else if(v > turnRadiusMax)
        entry[slot] = turnRadiusMax
}
//逐项粒度：未设置的项显示“自定义”按钮，点击填入该拐角当前生效值（视觉效果不变）；已设置的项可单项恢复默认
function customizeTurnRadius(row: TurnRadiusRow){
    const entry = ensureTurnRadiusEntry(row.lineId)
    if(!entry)
        return
    entry[row.slot] = row.initValue
        ?? cs.getTurnRadiusOf(saveStore.getLineById(row.lineId) ?? 1, '90')
}
function resetTurnRadius(lineId:number, slot:TurnRadiusSlot){
    const entry = editing.value?.turnRadiusPerLine?.[lineId]
    if(entry)
        entry[slot] = undefined
}
//滑块无法表示undefined：未设置时显示该拐角当前生效值（拖动即写入按点配置）
function turnRadiusFallback(lineId:number, slot:TurnRadiusSlot):number{
    const v = turnRadiusValue(lineId, slot)
    if(typeof v === 'number' && !isNaN(v))
        return v
    return cs.getTurnRadiusOf(saveStore.getLineById(lineId) ?? 1, '90')
}
function setTurnRadius(lineId:number, slot:TurnRadiusSlot, v:number){
    const entry = editing.value?.turnRadiusPerLine?.[lineId]
    if(entry && typeof v === 'number' && !isNaN(v))
        entry[slot] = v
}
function rangeInputVal(e:Event){
    return (e.target as HTMLInputElement).valueAsNumber
}
//不参与车站团：勾选后本点退出所有 cluster（与其他 sta 点互不贴合）；
//取消勾选恢复参与。变化需走与 sta 切换相同的“movedPoint”路径，
//在下一次画布点击时增量更新邻接表并重绘
function commitNoCluster(e:Event){
    if(!editing.value)
        return
    editing.value.noCluster = (e.target as HTMLInputElement).checked || undefined
    envStore.movedPoint = true
}
//数字输入框走 :value+@change（嵌套可选路径无法 v-model）：清空=跟随全局（行收起于“自定义”按钮）
function commitTurnRadius(lineId:number, slot:TurnRadiusSlot, e:Event){
    const t = e.target as HTMLInputElement
    const entry = ensureTurnRadiusEntry(lineId)
    if(!entry)
        return
    entry[slot] = t.value === '' ? undefined : t.valueAsNumber
    normalizeTurnRadius(lineId, slot)
}
//转角半径按方向显示：对所属线路跑 formalize（与渲染同一几何来源），
//找出紧邻本点的拐点（corner=顶点本身，nearHead/nearTail=衍生拐点），按其相对本点的坐标定方向；
//与点重合的衍生拐点无方向可定，跳过。属于多条线路时行标签带线路名前缀，每条线路独立成行/独立配置。
//单衍生拐点段的拐点同时携带 nearHead/nearTail 两个身份：另一身份即“对侧点”，其对应槽位与本行作用于同一拐点
type TurnRadiusCandidate = {
    lineId: number, slot: TurnRadiusSlot, dir: TurnRadiusDir, dist: number,
    rivalPtId?: number, rivalSlot?: TurnRadiusSlot, initValue?: number,
}
const turnRadiusRows = computed<TurnRadiusRow[]>(()=>{
    const pt = editing.value
    if(!pt)
        return []
    const lines = saveStore.getLinesByPt(pt.id)
    const multiLine = lines.length > 1
    const candidates: TurnRadiusCandidate[] = []
    const cornerInitByLine = new Map<number, number | undefined>()
    for(const line of lines){
        const cps = saveStore.getPtsByIds(line.pts)
        if(cps.length < 2)
            continue
        const fpts = formalize(cps)
        const ringLine = isRingByFormalPts(fpts)
        const n = fpts.length
        for(let i = 0; i < n; i++){
            const f = fpts[i]
            let slot: TurnRadiusSlot|undefined
            let rivalPtId: number|undefined
            let rivalSlot: TurnRadiusSlot|undefined
            if(f.ptId === pt.id){
                slot = 'corner'
            }
            else if(f.nearTailPtId === pt.id){
                slot = 'segTail'
                // 该 formal 点同时是段首身份 → 段内仅这一个衍生拐点，对侧即段首点
                if(f.nearHeadPtId !== undefined && f.nearHeadPtId !== pt.id){
                    rivalPtId = f.nearHeadPtId
                    rivalSlot = 'segHead'
                }
            }
            else if(f.nearHeadPtId === pt.id){
                slot = 'segHead'
                if(f.nearTailPtId !== undefined && f.nearTailPtId !== pt.id){
                    rivalPtId = f.nearTailPtId
                    rivalSlot = 'segTail'
                }
            }
            if(!slot)
                continue
            //该拐角当前生效的半径（与渲染同一解析链路）；非拐角（端点/前后共线）为 undefined
            const cornerable = ringLine ? i <= n - 2 : (i >= 1 && i <= n - 2)
            const prevIdx = i === 0 && ringLine ? n - 2 : i - 1
            const prevF = fpts[prevIdx]
            const nextF = fpts[i + 1]
            const initValue = cornerable && prevF && nextF
                ? cs.getEffectiveTurnRadiusAt(line, prevF, f, nextF)
                : undefined
            //非拐角完全不参与圆角（渲染侧对共线点跳过）：不产生任何配置行
            if(initValue === undefined)
                continue
            if(slot === 'corner'){
                //顶点即本点：无方向可定，只记录“自定义”初始值（环线重复出现时取首个）
                if(!cornerInitByLine.has(line.id))
                    cornerInitByLine.set(line.id, initValue)
                continue
            }
            const dx = f.pos[0] - pt.pos[0]
            const dy = f.pos[1] - pt.pos[1]
            const dir = turnRadiusDirOf(dx, dy)
            if(!dir)
                continue
            candidates.push({
                lineId: line.id,
                slot,
                dir,
                dist: Math.hypot(dx, dy),
                rivalPtId,
                rivalSlot,
                initValue,
            })
        }
    }
    //去重：同线路同槽位同方向（同线重复经过同站）只留一行（取较近者为代表），避免绑定同一字段的重复行
    const dedup = new Map<string, TurnRadiusCandidate>()
    for(const c of candidates){
        const k = `${c.lineId}|${c.dir}|${c.slot}`
        const ex = dedup.get(k)
        if(!ex || c.dist < ex.dist)
            dedup.set(k, c)
    }
    //每条线路一组：本点行恒在该组最上，方向拐点行按 左→左上→上→右上→右→右下→下→左下 顺序紧随其后；
    //同方向多候选（段首/段尾衍生拐点重合）按距离加“（近）/（远）”区分
    const rows: TurnRadiusRow[] = []
    for(const line of lines){
        //属于多条线路时：线路名单独成行显示（模板侧），字号/颜色与拐点称呼区分
        const lineName = multiLine ? (line.name || '未命名线路') : undefined
        const lineColor = multiLine ? line.color : undefined
        //“本点”行仅当该点在此线路上确实构成拐角（端点/前后共线时不参与圆角，不出行）
        if(cornerInitByLine.has(line.id))
            rows.push({ lineId: line.id, slot: 'corner', label: '本点', lineName, lineColor,
                initValue: cornerInitByLine.get(line.id) })
        for(const dir of turnRadiusDirOrder){
            const group = [...dedup.values()].filter(c=>c.lineId===line.id && c.dir===dir).sort((a,b)=>a.dist-b.dist)
            group.forEach((c, i)=>{
                const suffix = group.length > 1 ? (i === 0 ? '（近）' : '（远）') : ''
                rows.push({ lineId: line.id, slot: c.slot, label: `${c.dir}拐点${suffix}`,
                    lineName, lineColor, initValue: c.initValue,
                    rivalPtId: c.rivalPtId, rivalSlot: c.rivalSlot })
            })
        }
    }
    return rows
})
function turnRadiusRowKey(row: TurnRadiusRow){
    return `${row.label}|${row.lineId}|${row.slot}`
}
//冲突检测：本行与对侧点的 rivalSlot 作用于同一拐点，渲染取较小值；
//两边都已配置且本行值较大时本行不生效，提示用户并允许清空对侧的限制配置
const turnRadiusConflicts = computed(()=>{
    const res = new Map<string, { rivalName: string, rivalValue: number, row: TurnRadiusRow }>()
    const pt = editing.value
    if(!pt)
        return res
    for(const row of turnRadiusRows.value){
        if(row.rivalPtId === undefined || row.rivalSlot === undefined)
            continue
        const own = turnRadiusValue(row.lineId, row.slot)
        if(own === undefined)
            continue
        const rival = saveStore.getPtById(row.rivalPtId)
        const rivalValue = rival?.turnRadiusPerLine?.[row.lineId]?.[row.rivalSlot]
        if(rivalValue === undefined || own <= rivalValue)
            continue
        res.set(turnRadiusRowKey(row), {
            rivalName: rival?.name || `#${row.rivalPtId}`,
            rivalValue,
            row,
        })
    }
    return res
})
function clearTurnRadiusConflict(row: TurnRadiusRow){
    if(row.rivalPtId === undefined || row.rivalSlot === undefined)
        return
    const rival = saveStore.getPtById(row.rivalPtId)
    const rivalEntry = rival?.turnRadiusPerLine?.[row.lineId]
    if(!rival || !rivalEntry)
        return
    const v = rivalEntry[row.rivalSlot]
    if(v === undefined)
        return
    if(!window.confirm(`确定要清空对侧点【${rival.name || '#' + rival.id}】的限制配置（${v}）吗？清空后本点的值将生效`))
        return
    rivalEntry[row.rivalSlot] = undefined
}
//滑块无法表示undefined：未设置时显示回退链上的生效值（单点→全局→默认）
const carpetWidth = computed<number>({
    get: ()=> editing.value?.nameCarpet?.width ?? cs.config.staNameCarpet.width ?? 1,
    set: v => { if(editing.value?.nameCarpet) editing.value.nameCarpet.width = v }
})
const carpetOpacity = computed<number>({
    get: ()=> editing.value?.nameCarpet?.opacity ?? cs.config.staNameCarpet.opacity ?? 0.8,
    set: v => { if(editing.value?.nameCarpet) editing.value.nameCarpet.opacity = v }
})

// ===== 车站样式参数（diy-style-params §5.3）：当前链上各样式可单元级设置的
// 声明并集（scope !== 'global'；同名合并，链序优先），读写 pt.staStyleParams。
// v1 取并集不做认领过滤：给未被认领的点设参数只是不生效，无害。
// 链取本点自己的级联生效链（2026-12-07 修复：此前误用全局链 getActiveStaStyle，
// 点被线/组级链认领而全局链没有的样式时，本面板漏掉该样式的参数行）=====
const staParamRows = computed<{ decl: StyleParamDecl, styleId: string }[]>(() => {
    if(!editing.value)
        return []
    const active = getStaStyleForPoint(editing.value)
    const styles = active instanceof StaStyleChain ? active.styles : [active]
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
const staParamDecls = computed(() => staParamRows.value.map(r => r.decl))
/** 行级"来源样式/接管状态"标注（2026-12-08 diy/todo ③）：来源样式取声明样式的
 *  显示名；接管状态对本点以运行时探针（peekPointClaim，含 scope 顺延）逐样式
 *  判定，未接管的行不隐藏仅置灰（参数恒参与合并，仍可能经链顺延生效） */
const staRowNotes = computed(() => {
    if(!editing.value)
        return {}
    return rowNotesByParamName(staParamRows.value, staStyleClaimNotesForPoint(editing.value))
})
// 接管标注自愈（2026-12-09，同 TextTagOptions）：探针读沙箱录制缓存，缓存陈旧
// 时标注停在"判定中"——发现 pending 即补一帧触发录制，到达后响应式刷新出结论
watch(staRowNotes, notes => {
    if(Object.values(notes).some(n => n.claim === 'pending'))
        rerenderStaParamsDebounced()
})
// 折叠展示（2026-11-03）：初始折叠——折叠态只显示本点已设置的参数行；
// 全部未设置时区块收成"展开"入口；有已设置项且仍有未设置项时，已设置行
// 下方出现"展开剩余"按钮，手动展开才能查看/设置全部声明参数
const staParamsCollapsed = ref(true)
watch(() => editing.value?.id, () => { staParamsCollapsed.value = true })
const setStaParamCount = computed(() => {
    const sp = editing.value?.staStyleParams
    if(!sp)
        return 0
    return staParamDecls.value.filter(d => sp[d.name] !== undefined).length
})
const shownStaParamDecls = computed(() =>
    staParamsCollapsed.value
        ? staParamDecls.value.filter(d => editing.value?.staStyleParams?.[d.name] !== undefined)
        : staParamDecls.value)
/** 折叠态下是否还有未设置（未显示）的项：决定"展开剩余"按钮是否出现 */
const hasHiddenStaParams = computed(() => setStaParamCount.value < staParamDecls.value.length)
/** 上级决议值（本点未覆盖时的显示值）：归属线 ?? 归属组 ?? 全局 ?? 声明默认
 *  （2026-11-10 参数分层，leveled-chains.md §9.4——与渲染的预合并同口径） */
const staParamFallbacks = computed<StyleParamValues>(() => {
    const out: StyleParamValues = {}
    const pt = editing.value
    if(!pt)
        return out
    const lineP = getStaStyleParamsOwnerLine(pt.id)?.staStyleParams
    const groupP = getStaStyleParamsOwnerGroup(pt.id)?.staStyleParams
    const lowerUnit = (lineP || groupP) ? { ...groupP, ...lineP } : undefined
    for(const r of staParamRows.value)
        out[r.decl.name] = resolveStyleParams([r.decl], cs.config.staStyleParams[r.styleId], lowerUnit)[r.decl.name]
    return out
})
/** 参数改值重绘：滑块拖动事件密集，防抖（同 CarpetConfig 模式）；
 *  rerenderForParamPreview 在整帧渲染后等沙箱录制排空补一帧——激活在位时
 *  到达触发的渲染被门控挂起，不补帧则预览停在旧参数外观（2026-12-09） */
const rerenderStaParamsDebounced = debounce(rerenderForParamPreview, 500)
/**
 * clusterUnique 参数的团内警告（diy-style-params）：唯一参数的团级值取"成员中
 * 首个有效值"，用户在多个成员上重复设置通常不是本意——本点所在团（成员 ≥2）中：
 * - 仅一个成员有值 → 其余成员的该项提示"其他点已设置过该项"（值实际取那个点）；
 * - 两个以上成员同时有值 → 所有有值成员的该项提示多点冲突（渲染取首个有效值），
 *   无值成员仍提示"其他点已设置过该项"。
 */
const staParamWarnings = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    const pt = editing.value
    if(!pt)
        return out
    const uniqueDecls = staParamDecls.value.filter(d => d.clusterUnique !== false)
    if(uniqueDecls.length === 0)
        return out
    const cluster = useStaClusterStore().getStaClusterById(pt.id)
    if(!cluster || cluster.length < 2)
        return out
    for(const d of uniqueDecls){
        const othersSet = cluster.filter(m => m.id !== pt.id && m.staStyleParams?.[d.name] !== undefined).length
        const selfSet = pt.staStyleParams?.[d.name] !== undefined
        if(selfSet && othersSet > 0)
            out[d.name] = '车站团内多个点已设置该项，渲染取首个有效值'
        else if(!selfSet && othersSet > 0)
            out[d.name] = '车站团内其他点已设置过该项'
    }
    return out
})
function setStaParam(name: string, v: StyleParamValue){
    if(!editing.value)
        return
    ;(editing.value.staStyleParams ??= {})[name] = v
    rerenderStaParamsDebounced()
}
function unsetStaParam(name: string){
    const p = editing.value
    if(!p?.staStyleParams)
        return
    delete p.staStyleParams[name]
    if(Object.keys(p.staStyleParams).length === 0)
        p.staStyleParams = undefined
    rerenderStaParamsDebounced()
}

const emit = defineEmits<{
    (e:'changed'):void
}>()
let posCache:Coord|undefined = undefined
watch(() => editing.value,
  (newVal, oldVal) => {
    // 过滤掉“整个对象被替换”导致的触发
    if (newVal === oldVal && newVal){
        emit('changed')
        if(posCache && !isSameCoord(posCache, newVal.pos)){
            envStore.movedPoint = true
        }
    }
    if(newVal){
        posCache = [...newVal.pos]
    }
  },
  { deep: true }
)

defineExpose({
    startEditing
})
</script>

<template>
<SideBar ref="sidebar" @click="pCarpet?.closePanel()">
    <div v-if="editing" class="options">
        <div v-if="staNameSuppressedByStyle" class="staNameSuppressedNotice">
            ⚠ 本站站名受车站样式要求不予渲染<br/>
            此站名仅在编辑器中可见（半透明），导出时会消失
        </div>
        <h2>点坐标</h2>
        <div class="optionSection">
            <table class="fullWidth"><tbody>
                <tr>
                    <td>坐标</td>
                    <td class="coord">
                        <input type="number" v-model.number="editing.pos[0]"/><br/>
                        <input type="number" v-model.number="editing.pos[1]"/>
                    </td>
                </tr>
            </tbody></table>
        </div>
        <div v-if="!isLineTypeWithoutSta">
            <h2>运行方向</h2>
            <div class="optionSection runningDirection">
                <table v-if="runningDirRows.length > 1" class="fullWidth"><tbody>
                    <tr v-for="row in runningDirRows" :key="row.lineId">
                        <td>
                            <div class="lineName"
                                :style="row.lineColor ? { color: row.lineColor } : undefined"
                            >{{ row.lineName }}</div>
                        </td>
                        <td>
                            <select :value="runningDirValue(row.lineId)"
                                @change="setRunningDir(row.lineId, runningDirInputVal($event))">
                                <option :value="ControlPointRunningDir.none">无方向</option>
                                <option :value="ControlPointRunningDir.forward">{{ row.forwardLabel }}</option>
                                <option :value="ControlPointRunningDir.reverse">{{ row.reverseLabel }}</option>
                            </select>
                        </td>
                    </tr>
                </tbody></table>
                <template v-else-if="runningDirRows.length === 1">
                    <div v-for="row in runningDirRows" :key="row.lineId">
                        <table class="fullWidth"><tbody><tr><td>
                            <select :value="runningDirValue(row.lineId)"
                                @change="setRunningDir(row.lineId, runningDirInputVal($event))">
                                <option :value="ControlPointRunningDir.none">无方向</option>
                                <option :value="ControlPointRunningDir.forward">{{ row.forwardLabel }}</option>
                                <option :value="ControlPointRunningDir.reverse">{{ row.reverseLabel }}</option>
                            </select>
                        </td></tr></tbody></table>
                    </div>
                </template>
                <table v-else class="fullWidth"><tbody>
                    <tr><td>该点不属于任何线路</td></tr>
                </tbody></table>
            </div>
            <h2>站名尺寸</h2>
            <div class="optionSection">
                <div class="smallNote" style="text-align: center;">主站名</div>
                <div class="viewableRange" v-if="editing.nameSize!==undefined">
                    <input type="range" v-model.number="editing.nameSize" :min="0" :max="3" :step="0.25"/>
                    <input type="number" v-model.number="editing.nameSize" :min="0" :max="3"/>
                </div>
                <div class="smallNote" style="text-align: center;">副站名</div>
                <div class="viewableRange" v-if="editing.nameSSize!==undefined">
                    <input type="range" v-model.number="editing.nameSSize" :min="0" :max="3" :step="0.25"/>
                    <input type="number" v-model.number="editing.nameSSize" :min="0" :max="3"/>
                </div>
                <div class="smallNote" style="text-align: center;">
                    设为0使用默认大小<br/>
                    （即车站团内最大的“线路设置站名尺寸”，<br/>副站名均未设置时跟随主站名尺寸）<br/>
                    此处的设置仅影响本点，若站名被拖入<br/>车站团内其他点，则需要重新设置
                </div>
            </div>
            <h2>站名位置</h2>
            <div class="optionSection">
                <table class="fullWidth" v-if="editing.nameP"><tbody>
                    <tr>
                        <td>坐标</td>
                        <td class="coord">
                            <input type="number" v-model.number="editing.nameP[0]"/><br/>
                            <input type="number" v-model.number="editing.nameP[1]"/>
                        </td>
                    </tr>
                    <tr>
                        <td rowspan="2">对齐</td>
                        <td>
                            <select v-model="editing.anchorX">
                                <option :value="undefined">自动左右</option>
                                <option :value="1">靠左</option>
                                <option :value="0">居中</option>
                                <option :value="-1">靠右</option>
                            </select> 
                        </td>
                    </tr>
                    <tr>
                        <td>
                            <select v-model="editing.anchorY">
                                <option :value="undefined">自动上下</option>
                                <option :value="1">靠上</option>
                                <option :value="0">居中</option>
                                <option :value="-1">靠下</option>
                            </select> 
                        </td>
                    </tr>
                    <tr>
                        <td>
                            引导线
                        </td>
                        <td>
                            <select v-model="editing.noLeader">
                                <option :value="undefined">自动判断</option>
                                <option :value="true">无</option>
                                <option :value="false">有</option>
                            </select> 
                        </td>
                    </tr>
                    <tr>
                        <td>旋转</td>
                        <td>
                            <AngleInput v-model="editing.nameAngle"/>
                            <div class="smallNote">单位：角度制</div>
                        </td>
                    </tr>
                </tbody></table>
                <div class="namePosMemoryBtns" v-if="editing.nameP">
                    <button v-if="!hasNamePosMemory" class="minor" @click="writeNamePosMemory">写入记忆</button>
                    <template v-else>
                        <button class="minor" @click="writeNamePosMemory">覆盖记忆</button>
                        <button class="confirm" @click="useNamePosMemory">应用记忆</button>
                        <button class="cancel" @click="clearNamePosMemoryClick">清空记忆</button>
                    </template>
                </div>
                <div class="smallNote" v-if="editing.nameP && hasNamePosMemory" style="text-align: center;">
                    “记忆”用于临时记录上方表格中的设置，可用于创建统一的站点视觉效果，新命名的站将自动使用记忆值设置，修改时请<b>覆盖</b>，不再需要时请<b>清空</b>（退出编辑时自动清空）
                </div>
            </div>
            <template v-if="staCascadePreview">
                <h2>车站样式</h2>
                <div class="optionSection staStyleChainSection">
                    <StaStyleChainEditor :target="editing" />
                    <template v-if="hasStaStyles">
                        <StaStyleCascadePreview :preview="staCascadePreview" />
                        <div class="smallNote" style="text-align: center;">
                            顺序即优先级：靠前的样式先接管本站；<br/>
                            未认领的部分顺延给下级，最终由内置默认兜底
                        </div>
                    </template>
                </div>
            </template>
            <template v-if="staParamRows.length > 0">
                <h2>车站样式参数</h2>
                <!-- 折叠且有已设置项时本行让位给表单下方的"展开剩余"；
                     折叠且无已设置项时本行是"展开"入口并承担分隔横线 -->
                <div v-if="!staParamsCollapsed || setStaParamCount === 0"
                    class="staParamsToggle" :class="{ divided: shownStaParamDecls.length === 0 }">
                    <button class="lite" @click="staParamsCollapsed = !staParamsCollapsed">
                        {{ staParamsCollapsed ? '展开' : '收起' }}
                    </button>
                    <span v-if="setStaParamCount > 0" class="smallNote">已设置 {{ setStaParamCount }} 项</span>
                </div>
                <div v-if="shownStaParamDecls.length > 0" class="optionSection">
                    <StyleParamsForm
                        :decls="shownStaParamDecls"
                        :values="editing.staStyleParams"
                        :fallbacks="staParamFallbacks"
                        :warnings="staParamWarnings"
                        :row-notes="staRowNotes"
                        fallback-label="跟随上级"
                        cluster-badges
                        @set="setStaParam"
                        @unset="unsetStaParam" />
                    <div v-if="staParamsCollapsed && hasHiddenStaParams" class="staParamsExpandRest">
                        <button class="lite confirm" @click="staParamsCollapsed = false">
                            展开剩余{{ staParamDecls.length - setStaParamCount }}项
                        </button>
                    </div>
                    <div class="smallNote" style="text-align: center;">
                        此处设置仅影响本站，覆盖线路/线路组/全局参数值；<br/>未接管的样式（置灰行）设置后不生效<br/>
                        <template v-if="staParamDecls.some(d => d.clusterUnique !== false)">
                            标注"团内唯一"的参数会影响整个车站团（取团内首个有效值）
                        </template>
                    </div>
                </div>
            </template>
            <h2>站名白边</h2>
            <div class="optionSection pointCarpet">
                <table class="fullWidth"><tbody>
                    <template v-if="editing.nameCarpet">
                        <tr>
                            <td style="width: 76px;">宽度倍率</td>
                            <td>
                                <input type="number" v-model.number.lazy="editing.nameCarpet.width"
                                    :min="0" :step="0.1" placeholder="跟随全局"
                                    @change="normalizeCarpetNumber('width')"/>
                                <input type="range" v-model.number="carpetWidth"
                                    :min="0" :max="2" :step="0.25"/>
                            </td>
                        </tr>
                        <tr>
                            <td>不透明度</td>
                            <td>
                                <input type="number" v-model.number.lazy="editing.nameCarpet.opacity"
                                    :min="0" :max="1" :step="0.05" placeholder="跟随全局"
                                    @change="normalizeCarpetNumber('opacity')"/>
                                <input type="range" v-model.number="carpetOpacity"
                                    :min="0" :max="1" :step="0.1"/>
                            </td>
                        </tr>
                        <tr>
                            <td>颜色</td>
                            <td>
                                <template v-if="editing.nameCarpet.color !== undefined">
                                    <AuColorPicker ref="pCarpet" v-model="editing.nameCarpet.color" :pos="-120"
                                        @done="emit('changed')"
                                        :panel-click-stop-propagation="true" :entry-respond-delay="1">
                                    </AuColorPicker>
                                    <div style="margin-top: 4px;">
                                        <button class="lite" @click="resetCarpetColor">恢复默认</button>
                                    </div>
                                </template>
                                <button v-else class="lite" @click="customizeCarpetColor">自定义</button>
                            </td>
                        </tr>
                        <tr>
                            <td colspan="2">
                                <button class="lite" @click="resetCarpet">恢复全局设置</button>
                            </td>
                        </tr>
                    </template>
                    <tr v-else>
                        <td>
                            <button class="lite" @click="customizeCarpet">自定义</button>
                        </td>
                    </tr>
                </tbody></table>
            </div>
            <h2>拼音转换</h2>
            <div class="optionSection">
                <table class="fullWidth"><tbody>
                    <tr>
                        <td>设置</td>
                        <td>
                            <select v-model="editing.pinyinConvertPreset">
                                <option :value="undefined">跟随存档默认</option>
                                <option :value="null">不转换</option>
                                <option v-if="pinyinPresetRefStale" :value="editing.pinyinConvertPreset">预设已失效</option>
                                <option v-for="p in cs.config.pinyinConvertPresets" :key="p.name" :value="p.name">{{ p.name }}</option>
                            </select>
                        </td>
                    </tr>
                </tbody></table>
                <div class="smallNote" style="text-align: center;">
                    此项决定本点副站名用哪份设置做拼音转换<br/>
                    预设可在“设置-站名拼音转换”中新建
                </div>
            </div>
            <h2>站名横向/纵向缩放</h2>
            <div class="optionSection nameScale">
                <table v-if="!hasNameScale" class="fullWidth"><tbody>
                    <tr>
                        <td>
                            <button class="lite" @click="customizeNameScale">自定义</button>
                        </td>
                    </tr>
                </tbody></table>
                <template v-else>
                <table class="fullWidth"><tbody>
                    <tr>
                        <td>主站名</td>
                        <td>
                            <div class="smallNote">横向</div>
                            <ScaleInput v-model="editing.nameScaleX" placeholder="默认"/>
                            <div class="smallNote">纵向</div>
                            <ScaleInput v-model="editing.nameScaleY" placeholder="默认"/>
                        </td>
                    </tr>
                    <tr>
                        <td>副站名</td>
                        <td>
                            <div class="smallNote">横向</div>
                            <template v-if="editing.nameSScaleX!==undefined">
                                <ScaleInput v-model="editing.nameSScaleX" placeholder="跟随主值"
                                    cancelable @cancel="clearSubScaleX"/>
                            </template>
                            <button v-else class="lite" @click="setSubScaleX">点击单独设置</button>
                            <div class="smallNote">纵向</div>
                            <template v-if="editing.nameSScaleY!==undefined">
                                <ScaleInput v-model="editing.nameSScaleY" placeholder="跟随主值"
                                    cancelable @cancel="clearSubScaleY"/>
                            </template>
                            <button v-else class="lite" @click="setSubScaleY">点击单独设置</button>
                            <div class="smallNote">未单独设置时跟随主站名缩放</div>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="2">
                            <button class="lite" @click="resetNameScale">清除缩放设置</button>
                        </td>
                    </tr>
                </tbody></table>
                <div class="smallNote" style="text-align: center;">
                    此节的设置不属于站名位置“记忆”，<br/>写入/应用记忆时不会记录和覆盖缩放值
                </div>
                </template>
            </div>
            <h2>车站团</h2>
            <div class="optionSection">
                <label class="noClusterChk" v-if="editing.sta === ControlPointSta.sta">
                    <input type="checkbox" :checked="!!editing.noCluster" @change="commitNoCluster"/>
                    不参与车站团
                </label>
                <div class="smallNote" style="text-align: center;" v-else>该点不是车站，不参与车站团</div>
            </div>
        </div>
        <h2>转角半径</h2>
        <div class="optionSection turnRadius">
            <table class="fullWidth"><tbody>
                <tr v-for="row in turnRadiusRows" :key="turnRadiusRowKey(row)">
                    <td>
                        <div v-if="row.lineName !== undefined" class="lineName"
                            :style="row.lineColor ? { color: row.lineColor } : undefined"
                        >{{ row.lineName }}</div>
                        {{ row.label }}
                    </td>
                    <td>
                        <template v-if="turnRadiusValue(row.lineId, row.slot) !== undefined">
                            <input type="number" :value="turnRadiusValue(row.lineId, row.slot)"
                                :min="0" :max="turnRadiusMax" placeholder="跟随全局"
                                @change="commitTurnRadius(row.lineId, row.slot, $event)"/>
                            <input type="range" :value="turnRadiusFallback(row.lineId, row.slot)"
                                :min="0" :max="150" :step="5"
                                @input="setTurnRadius(row.lineId, row.slot, rangeInputVal($event))"/>
                            <div v-if="turnRadiusConflicts.get(turnRadiusRowKey(row))" class="smallNoteVital">
                                ⚠ 当前值受对侧点 ({{ turnRadiusConflicts.get(turnRadiusRowKey(row))!.rivalName }})
                                的配置（{{ turnRadiusConflicts.get(turnRadiusRowKey(row))!.rivalValue }}）限制，无法生效
                            </div>
                            <div class="btns">
                                <button class="lite" @click="resetTurnRadius(row.lineId, row.slot)">恢复默认</button>
                                <button v-if="turnRadiusConflicts.get(turnRadiusRowKey(row))"
                                    class="lite cancel" @click="clearTurnRadiusConflict(row)">清空冲突设置</button>
                            </div>
                        </template>
                        <button v-else class="lite" @click="customizeTurnRadius(row)">自定义</button>
                    </td>
                </tr>
            </tbody></table>
        </div>
        <h2 v-if="editing.sta === ControlPointSta.sta">车站编号</h2>
        <div v-if="editing.sta === ControlPointSta.sta" class="optionSection staNumberSection">
                <table class="fullWidth"><tbody>
                    <tr v-for="row in staNumberRows" :key="row.lineId">
                        <td>
                            <div v-if="row.lineName !== undefined" class="lineName"
                                :style="row.lineColor ? { color: row.lineColor } : undefined"
                            >{{ row.lineName }}</div>
                            编号
                        </td>
                        <td>
                            <input :value="staNumberValue(row.lineId)" placeholder="未编号"
                                @change="commitStaNumber(row.lineId, $event)"/>
                            <label class="skipAutoChk">
                                <input type="checkbox" :checked="staNumberSkipValue(row.lineId)"
                                    @change="commitStaNumberSkip(row.lineId, $event)"/>
                                自动生成时，跳过本站
                            </label>
                        </td>
                    </tr>
                </tbody></table>
        </div>
        <h2>拆分线路</h2>
        <div class="optionSection">
            <button v-if="!showLineSplitMenu" @click="showLineSplitMenu=true"
                class="minor" style="margin: auto;display: block;"
            >此处可拆{{ splittableLinesHere.length }}条线路</button>
            <template v-else>
                <table class="fullWidth"><tbody>
                    <tr>
                        <td>拆分</td>
                        <td v-if="splittableLinesHere.length>0">
                            <div v-for="spl in splittableLinesHere">
                                <button :style="{
                                    backgroundColor:spl.color,
                                    color:spl.tagTextColor ?? colorProcStore.colorProcInvBinary.convert(spl.color)
                                    }"
                                    @click="splitLineByThisPt(spl.id, spl.name)"
                                >
                                {{ spl.name || '<未命名线路>' }}
                                </button>
                            </div>
                        </td>
                        <td v-else>此处无可拆线路</td>
                    </tr>
                </tbody></table>
                <div class="smallNote">
                    无法拆分：线路端点、线路端点的邻点、线路自交点（注：环线也有端点）<br>
                    如果非上述情况依然不能拆分，请尝试使用“设置-杂项-修复线路节点重复问题”或咨询管理员
                </div>
            </template>
        </div>
        <h2>合并线路</h2>
        <div class="optionSection">
            <button v-if="!showLineMergeMenu" @click="showLineMergeMenu=true"
                class="minor" style="margin: auto;display: block;"
            >{{ canMergeLinesHere ? '此处可以合并线路':'此处无法合并线路' }}</button>
            <template v-else>
                <table class="fullWidth"><tbody>
                    <template v-if="canMergeLinesHere">
                        <tr>
                            <td>保留</td>
                            <td>
                                <select v-model="mergingLine1Id" class="lineMergeSelect">
                                    <option :value="0">请选择线路</option>
                                    <option v-for="line in mergeableLinesHere" :value="line.id">
                                        {{line.name || '<未命名线路>'}}
                                    </option>
                                </select>
                            </td>
                        </tr>
                        <tr>
                            <td>消失</td>
                            <td>
                                <select v-model="mergingLine2Id" class="lineMergeSelect">
                                    <option :value="0">请选择线路</option>
                                    <option v-for="line in mergeableLinesHere" :value="line.id">
                                        {{line.name || '<未命名线路>'}}
                                    </option>
                                </select>
                            </td>
                        </tr>
                        <tr v-if="mergingLine1Id && mergingLine2Id && mergingLine1Id!==mergingLine2Id">
                            <td colspan="2">
                                <button @click="mergeLinesByThisPt">
                                    合并
                                </button>
                            </td>
                        </tr>
                    </template>
                    <tr v-else>
                        <td>此处无法合并线路</td>
                    </tr>
                </tbody></table>
                <div class="smallNote">
                    无法合并：至少2条线路以此为端点（环线端点除外）才能进行合并，环线需先手动移除端点
                </div>
            </template>
        </div>
    </div>
    <div class="smallNote" style="text-align: center;">
        <b>右键点击站名</b>可直接打开本菜单<br/>
        <b>右键点击站点</b>可以旋转站点<br/>
        <b>右键+ctrl点击站点</b>可以切换站点显示
    </div>
</SideBar>
</template>

<style scoped lang="scss">
.staNameSuppressedNotice{
    margin: 4px 2px 8px;
    padding: 6px 8px;
    border: 1px solid #e0a800;
    border-radius: 6px;
    background-color: #fff3cd;
    color: #856404;
    font-size: 12px;
    font-weight: bold;
    text-align: center;
    line-height: 1.6;
}
.lineMergeSelect{
    max-width: 180px;
}
.noClusterChk{
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
}
.namePosMemoryBtns{
    display: flex;
    gap: 6px;
    justify-content: center;
    margin-top: 6px;
}
.staParamsToggle{
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
    margin: 4px 0 10px 0;
    //折起且无已设置项时不渲染 optionSection，分隔横线由本行承担（同 options.scss 的 .optionSection）
    &.divided{
        border-bottom: 1px solid #aaa;
        padding-bottom: 10px;
    }
}
.staParamsExpandRest{
    display: flex;
    justify-content: center;
    margin: 6px 0 2px 0;
}
.pointCarpet{
    input{
        width: 100px;
    }
    .lite{
        text-decoration: underline;
    }
    &:deep(.acp){
        margin: auto;
    }
}
.nameScale{
    .lite{
        text-decoration: underline;
    }
}
.staStyleChainSection{
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.runningDirection{
    .lineName{
        text-align: center;
        font-size: 14px;
    }
}
.turnRadius{
    input[type="number"]{
        width: 100px;
    }
    .lite{
        text-decoration: underline;
    }
    .lineName{
        font-size: 14px;
    }
    .btns{
        display: flex;
        justify-content: center;
        gap: 10px;
    }
}
.staNumberSection{
    input:not([type="checkbox"]){
        width: 110px;
    }
    .lineName{
        font-size: 14px;
    }
    .skipAutoChk{
        display: block;
        font-size: 12px;
        margin-top: 4px;
        white-space: nowrap;
    }
}
</style>