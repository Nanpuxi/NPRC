<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script lang="ts" setup>
import { storeToRefs } from 'pinia';
import ConfigSection from './shared/ConfigSection.vue';
import { configDefault, useConfigStore } from 'aarc-core/models/stores/configStore';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { debounce } from 'aarc-core/utils/lang/debounce';
import { watch } from 'vue';

const cs = useConfigStore()
const envStore = useEnvStore()
const { config } = storeToRefs(cs)

watch(() => [
    config.value.terrainSmooth,
    config.value.lineTurnAreaRadius,
    config.value.lineTurn45Ratio,
    config.value.lineTurn135Ratio,
], debounce(() => envStore.rerender([], []), 500))

//数字输入框能被清空（valueAsNumber 为 NaN）：基础值夹到 0~1000，倍率必须为正，否则回退默认
const turnRadiusMax = 1000
function repairTurnBase(e:Event){
    const v = (e.target as HTMLInputElement).valueAsNumber
    config.value.lineTurnAreaRadius = Number.isFinite(v)
        ? Math.min(Math.max(v, 0), turnRadiusMax)
        : configDefault.lineTurnAreaRadius
}
function repairTurnRatio(key:'lineTurn45Ratio'|'lineTurn135Ratio', e:Event){
    const v = (e.target as HTMLInputElement).valueAsNumber
    config.value[key] = Number.isFinite(v) && v > 0 ? v : configDefault[key]
}
</script>

<template>
<ConfigSection :title="'圆角和平滑'">
    <table class="fullWidth"><tbody>
        <tr>
            <th colspan="2">
                线路圆角
            </th>
        </tr>
        <tr>
            <td>转弯半径基础值</td>
            <td>
                <input type="number" :value="config.lineTurnAreaRadius"
                    :min="0" :max="turnRadiusMax" :step="1"
                    @change="repairTurnBase"/>
                <div class="smallNote">90° 转弯的圆角半径基准；普通线路还会乘线宽倍率</div>
            </td>
        </tr>
        <tr>
            <td>缓拐角</td>
            <td>
                <input type="number" :value="config.lineTurn45Ratio"
                    :min="0.01" :step="0.05"
                    @change="repairTurnRatio('lineTurn45Ratio', $event)"/>
                <div class="smallNote">缓拐角处半径=基础值×本倍率</div>
                <div class="smallNote">默认 {{ configDefault.lineTurn45Ratio.toFixed(2) }}；清空恢复默认</div>
            </td>
        </tr>
        <tr>
            <td>尖拐角</td>
            <td>
                <input type="number" :value="config.lineTurn135Ratio"
                    :min="0.01" :step="0.05"
                    @change="repairTurnRatio('lineTurn135Ratio', $event)"/>
                <div class="smallNote">尖拐角处半径=基础值×本倍率</div>
                <div class="smallNote">默认 {{ configDefault.lineTurn135Ratio.toFixed(2) }}；清空恢复默认</div>
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <div class="smallNote">
                    控制点设置面板可单独设置转角半径（可覆盖以上全局设置）
                </div>
            </td>
        </tr>
        <tr>
            <th colspan="2">
                地形平滑
            </th>
        </tr>
        <tr>
            <td>开关</td>
            <td>
                <select v-model="config.terrainSmooth">
                    <option :value="true">开启</option>
                    <option :value="false">完全关闭</option>
                </select>
                <div class="smallNote">地形线路衔接处的圆角平滑过渡</div>
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <div class="smallNote">
                    对于纯路网图等使用场景，建议完全关闭
                </div>
                <div class="smallNote">
                    对于线框等情况，建议使用线路设置面板单独进行关闭
                </div>
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <div class="smallNote">白边请在“白边”菜单进行设置</div>
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
</template>
