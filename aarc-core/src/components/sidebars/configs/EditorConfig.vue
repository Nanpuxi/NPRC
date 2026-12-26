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
import { useEditorLocalConfigStore } from 'aarc-core/app/localConfig/editorLocalConfig';
import ConfigSection from './shared/ConfigSection.vue';
import PerformanceConfig from './PerformanceConfig.vue';
import { storeToRefs } from 'pinia';
import { onMounted } from 'vue';
import { ControlPointSta } from 'aarc-core/models/save.ts';

const configStore = useEditorLocalConfigStore()
const { duplicateNameDistThrs, allowMergePtAndTerrain, ignoreStyleAndSpan, staNameSnapDiagonal, gridLabelSize, lineExtendSta, textTagClickMode } = storeToRefs(configStore)

onMounted(()=>{
    configStore.backCompat()
})
</script>

<template>
<ConfigSection :title="'编辑器'">
    <table><tbody>
        <tr><th>文本标签点击判定</th></tr>
        <tr>
            <td>
                <select v-model="textTagClickMode">
                    <option value="rect">仅矩形</option>
                    <option value="anchor">仅原点</option>
                    <option value="rectAndAnchor">矩形+原点</option>
                </select>
                <div class="explain">
                    <p>点击文本标签时的命中判定方式：仅当点击落在标签矩形内、仅当点击足够靠近锚点、或两者任一命中。</p>
                </div>
            </td>
        </tr>
        <tr><th>线路延长站点类型</th></tr>
        <tr>
            <td>
                <select v-model="lineExtendSta">
                    <option :value="undefined">跟随末端</option>
                    <option :value="ControlPointSta.plain">固定（控制点）</option>
                    <option :value="ControlPointSta.sta">固定（车站点）</option>
                </select>
                <div class="explain">
                    <p>拖动线路延长手柄形成的站点类型</p>
                </div>
            </td>
        </tr>
        <tr><th>站名重复距离判定</th></tr>
        <tr>
            <td>
                <input v-model="duplicateNameDistThrs" placeholder="0-1000"/>
                <div>
                    <button class="minor" @click="duplicateNameDistThrs = 0">严格</button>
                    <button class="minor" @click="duplicateNameDistThrs = 200">标准</button>
                    <button class="minor" @click="duplicateNameDistThrs = 99999">关闭</button>
                </div>
                <div class="explain">
                    <p>当两个站的距离小于该值时，不会对“站名重复”作出警告，允许“靠近的地铁站与电车站同名”这种设计。</p>
                </div>
            </td>
        </tr>
        <tr><th>线路点与地形点合并</th></tr>
        <tr>
            <td>
                <select v-model="allowMergePtAndTerrain">
                    <option :value="false">不允许</option>
                    <option :value="true">允许</option>
                </select>
                <div class="explain">
                    <p>是否允许普通线路点与地形点在同坐标时自动合并。</p>
                </div>
            </td>
        </tr>
        <tr><th>无视样式和分段</th></tr>
        <tr>
            <td>
                <select v-model="ignoreStyleAndSpan">
                    <option :value="false">关闭</option>
                    <option :value="true">开启</option>
                </select>
                <div class="explain">
                    <p>如果卡顿，可以考虑关闭分段计算+隐藏线路样式，提高渲染效率，导出/预览时再恢复即可</p>
                </div>
            </td>
        </tr>
        <tr><th>斜向站名吸附</th></tr>
        <tr>
            <td>
                <select v-model="staNameSnapDiagonal">
                    <option value="inner">仅启用内侧</option>
                    <option value="outer">仅启用外侧</option>
                    <option value="both">同时启用</option>
                </select>
                <div class="explain">
                    <p>控制斜向站名吸附的位置：内侧（距离=正交距离）、外侧（距离=正交距离×√2）、或两者同时启用。</p>
                </div>
            </td>
        </tr>
        <tr><th>网格数字大小</th></tr>
        <tr>
            <td>
                <input v-model.number="gridLabelSize" type="range" :min="0" :max="8" :step="0.5"/>
                <div>{{ gridLabelSize }}</div>
                <div class="explain">
                    <p>控制网格线数字标注的相对大小<br/>（设为0则不显示）</p>
                </div>
            </td>
        </tr>
        <tr>
            <td>
                <div class="explain">
                    此处所有设置都存储在浏览器内（不随存档存储）
                </div>
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
<PerformanceConfig />
</template>

<style lang="scss" scoped>
input{
    width: 100px;
    text-align: center;
}
</style>