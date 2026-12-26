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
import { watch } from 'vue';
import ConfigSection from '../../configs/shared/ConfigSection.vue';
import { storeToRefs } from 'pinia';
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore';
import { fromYMD } from 'aarc-core/utils/timeUtils/timeStr';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher';

const { showPop } = useUniqueComponentsStore()
const mainCvsDispatcher = useMainCvsDispatcher()
const { timeMoment, timeMomentStr, timeConfig } = storeToRefs(useRenderOptionsStore())

watch(()=>({  
    time: timeMoment.value,
    cfg: timeConfig.value
}), ()=>{
    if(timeConfig.value.enabledPreview){
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }
}, { deep: true })
watch(()=>timeConfig.value.enabledPreview, (newVal, oldVal)=>{
    if(!newVal && oldVal){
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }
})
watch(()=>timeMomentStr.value, (newVal)=>{
    timeMoment.value = fromYMD(newVal, x=>showPop(x, 'failed'))
})
</script>

<template>
<ConfigSection :title="'导出特定时间点'">
<table class="fullWidth"><tbody>
    <tr>
        <td style="width: 120px;">
            预览
        </td>
        <td>
            <input v-model="timeConfig.enabledPreview" type="checkbox"/>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <input v-model.lazy="timeMomentStr" placeholder="YYYY-MM-DD"/>
        </td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote" style="text-align: left;">
            可填写：2015（仅年份）<br/>
            或：2015-3（年-月）<br/>
            或：2015-3-15（年-月-日）
        </td>
    </tr>
</tbody></table>
</ConfigSection>
</template>