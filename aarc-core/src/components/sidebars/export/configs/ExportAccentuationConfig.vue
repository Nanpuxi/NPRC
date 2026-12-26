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
import ConfigSection from '../../configs/shared/ConfigSection.vue';
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore';
import { computed, onMounted, ref, watch } from 'vue';
import { Line, LineType } from 'aarc-core/models/save';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import sortLinesByName from 'aarc-core/utils/lineUtils/sortLinesByName';
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher';

const saveStore = useSaveStore()
const mainCvsDispatcher = useMainCvsDispatcher()
const { accentuationEnabled, accentuationLineIds, accentuationConfig } = storeToRefs(useRenderOptionsStore())

const addingLineId = ref<number>(-1)
const selectedLines = ref<Line[]>([])
async function handleSelectChange(){
    let adding = addingLineId.value // 存储选中值
    if(adding == -1)
        return
    addingLineId.value = -1; // 复位
    await new Promise(r=>window.setTimeout(r, 100))
    if(adding > 0){
        const line = saveStore.getLineById(adding)
        if(line && selectedLines.value.indexOf(line) < 0){
            selectedLines.value.push(line)
            syncToAccIds()
        }
    }
    else if(adding == -2){
        // 选项中，-2表示添加整个组
        for(const line of linesForSelect.value){
            if(selectedLines.value.indexOf(line) < 0){
                selectedLines.value.push(line)
            }
        }
        syncToAccIds()
    }
}
function removeLine(line: Line){
    selectedLines.value = selectedLines.value.filter(l => l !== line)
    syncToAccIds()
}
function removeAll(){
    selectedLines.value = []
    syncToAccIds()
}

watch(()=>({ 
    enabled: accentuationEnabled.value, 
    ids: accentuationLineIds.value,
    cfg: accentuationConfig.value
}), ()=>{
    if(accentuationConfig.value.enabledPreview){
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }
}, { deep: true })
watch(()=>accentuationConfig.value.enabledPreview, (newVal, oldVal)=>{
    if(!newVal && oldVal){
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }
})

const addingLineGroupId = ref<number>(-1)
const lineGroupsForSelect = computed(()=>{
    if(!saveStore.save?.lineGroups)
        return []
    return saveStore.save.lineGroups.filter(l => l.lineType == LineType.common)
})
const linesForSelect = computed(()=>{
    if(!saveStore.save?.lines)
        return []
    let lines = saveStore.save.lines.filter(l => l.type == LineType.common && !l.parent && !accentuationLineIds.value.includes(l.id))
    if(addingLineGroupId.value > -1){
        lines = lines.filter(l => (l.group ?? 0) == addingLineGroupId.value)
    }
    // 按名称排序（如果以数字开头，则按其数字升序排序，有数字的排在没数字的前面）
    sortLinesByName(lines)
    return lines
})

function syncToAccIds(){
    accentuationLineIds.value = [...selectedLines.value.map(l => l.id)]
}
function syncFromAccIds(){
    for(const id of accentuationLineIds.value){
        const line = saveStore.getLineById(id)
        if(line && selectedLines.value.indexOf(line) < 0){
            selectedLines.value.push(line)
        }
    }
}

onMounted(()=>{
    syncFromAccIds()
})
</script>

<template>
<ConfigSection :title="'线路突出强调'">
    <table class="fullWidth"><tbody>
        <!-- <tr> 目前没什么用，也许以后有了更细粒度的持久化（每个画布）再加回来
            <td colspan="2">
                <button :class="accentuationEnabled?'confirm':'off'" @click="accentuationEnabled = !accentuationEnabled">
                    {{ accentuationEnabled ? '已经启用':'点击启用' }}
                </button>
            </td>
        </tr> -->
        <tr>
            <td colspan="2">
                <select v-model="addingLineGroupId">
                    <option :value="-1">所有线路组</option>
                    <option :value="0">默认分组</option>
                    <option v-for="g in lineGroupsForSelect" :value="g.id">{{ g.name }}</option>
                </select><br/>
                <select @change="handleSelectChange" v-model="addingLineId">
                    <option :value="-1">点击添加目标线路</option>
                    <option v-if="addingLineGroupId > -1 && linesForSelect.length > 1" :value="-2">&lt;添加整个组&gt;</option>
                    <option v-for="l in linesForSelect" :value="l.id">{{ l.name }}</option>
                </select>
                <div class="acc-lines-selected">
                    <div v-for="line in selectedLines">
                        <div class="acc-line-name">
                            {{ line.name }}
                        </div>
                        <button class="lite" @click="removeLine(line)">×</button>
                    </div>
                </div>
                <button v-if="selectedLines.length>0" class="lite cancel" style="margin-top: 10px;"
                    @click="removeAll">清空所有</button>
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <div class="smallNote">
                    仅下方的设置会保存在浏览器中
                </div>
            </td>
        </tr>
        <tr>
            <td style="width: 120px;">预览</td>
            <td>
                <input v-model="accentuationConfig.enabledPreview" type="checkbox"/>
            </td>
        </tr>
        <tr>
            <td>扩展同色目标</td>
            <td>
                <input v-model="accentuationConfig.spread" type="checkbox"/>
            </td>
        </tr>
        <tr>
            <td>包括地形</td>
            <td>
                <input v-model="accentuationConfig.terrain" type="checkbox"/>
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
</template>

<style scoped lang="scss">
.acc-lines-selected{
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 5px;
    &>div{
        display: flex;
        align-items: center;
        gap: 5px;
        background-color: white;
        color: #666;
        padding: 3px 5px;
        border-radius: 5px;
        &>button{
            color: #666;
        }
    }
}
</style>