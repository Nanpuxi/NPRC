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
import ConfigSection from './shared/ConfigSection.vue';
import { storeToRefs } from 'pinia';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { clamp } from 'aarc-core/utils/lang/clamp';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { usePreventLeavingUnsavedStore } from 'aarc-core/utils/eventUtils/preventLeavingUnsaved';
import { onMounted } from 'vue';

const envStore = useEnvStore()
const { preventLeaving } = usePreventLeavingUnsavedStore()
const { config } = storeToRefs(useConfigStore())
function applyLineWidthMapped(width:string, setItem:'staSize'|'staNameSize'|'staNameSSize'|'staSnapSize'|'staNameSnapSize', value?:string){
    config.value.lineWidthMapped ??= {}
    const valueNum = value ? parseFloat(value) : NaN
    const lwm = config.value.lineWidthMapped
    if(!lwm[width])
        lwm[width] = {}
    if(!isNaN(valueNum))
        lwm[width][setItem] = clamp(valueNum, 0.1, 3)
    else
        lwm[width][setItem] = undefined
    preventLeaving() //不再立即rerender（会使cluster缓存失效，重绘耗时），手动标记未保存
}

onMounted(()=>{
    config.value.lineWidthMapped ??= {}
})
</script>

<template>
<ConfigSection :title="'线宽对应参数'">
<div class="lineWidthMappedOuter">
    <table class="fullWidth lineWidthMapped">
        <tbody>
        <tr>
            <td class="explain" colspan="7">
                设置特定宽度的线路对应的<br/>车站/站名/副站名/吸附大小<br/>
                (会被线路单独设置覆盖，留空表示不设置)
            </td>
        </tr>
        <tr>
            <th></th>
            <th>车站</th>
            <th>站名</th>
            <th>副站名</th>
            <th>吸附</th>
            <th>站名吸附</th>
            <th></th>
        </tr>
        <tr v-for="width in ['0.5', '0.75', '1', '1.25', '1.5', '1.75', '2']">
            <td>{{ width }}</td>
            <td>
                <input :value="config.lineWidthMapped[width]?.staSize" :placeholder="width"
                    @blur="e=>applyLineWidthMapped(width, 'staSize', (e.target as HTMLInputElement).value)"/>
            </td>
            <td>
                <input :value="config.lineWidthMapped[width]?.staNameSize" :placeholder="width"
                    @blur="e=>applyLineWidthMapped(width, 'staNameSize', (e.target as HTMLInputElement).value)"/>
            </td>
            <td>
                <input :value="config.lineWidthMapped[width]?.staNameSSize" placeholder="跟随站名"
                    @blur="e=>applyLineWidthMapped(width, 'staNameSSize', (e.target as HTMLInputElement).value)"/>
            </td>
            <td>
                <input :value="config.lineWidthMapped[width]?.staSnapSize" :placeholder="width"
                    @blur="e=>applyLineWidthMapped(width, 'staSnapSize', (e.target as HTMLInputElement).value)"/>
            </td>
            <td>
                <input :value="config.lineWidthMapped[width]?.staNameSnapSize" :placeholder="width"
                    @blur="e=>applyLineWidthMapped(width, 'staNameSnapSize', (e.target as HTMLInputElement).value)"/>
            </td>
            <td>{{ width }}</td>
        </tr>
        <tr>
            <td colspan="7">
                <button @click="envStore.rerender()" style="display: block;">手动触发重绘</button>
                <div class="explain">
                    修改后需要重绘才能看到实际效果，<br/>较大的图中首次重绘可能耗时较久
                </div>
                <div class="smallNote" style="text-align: left;">也可不点击此处，直接继续编辑也会触发重绘</div>
            </td>
        </tr>
        <tr>
            <td class="explain" colspan="7">
                “副站名”列留空时跟随“站名”列的尺寸
            </td>
        </tr>
        <tr>
            <td class="explain" colspan="7">
                站名在斜角的吸附行为<br/>可在“编辑器-斜向站名吸附”中调整
            </td>
        </tr>
        <tr>
            <td class="explain" colspan="7">
                调小车站尺寸和吸附距离可能会造成<br/>
                换乘站脱离，请手动拼合脱离处
            </td>
        </tr>
        <tr>
            <td class="explain" colspan="7">
                自由点的车站团生成逻辑请在<br/>“自由区间方向”栏目中进行调整，<br/>可设置更严格的判定也可关闭
            </td>
        </tr>
    </tbody></table>
</div>
</ConfigSection>
</template>

<style lang="scss" scoped>
.lineWidthMappedOuter{
    width: 100%;
    overflow-x: auto;
}
.lineWidthMapped{
    input{
        width: 75px;
        margin: 0px;
        &::placeholder {
            color: #aaa;
        }
    }
}
.explain{
    text-align: left;
}
</style>