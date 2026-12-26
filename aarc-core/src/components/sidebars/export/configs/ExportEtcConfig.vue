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
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore';
import { storeToRefs } from 'pinia';
import ConfigSection from '../../configs/shared/ConfigSection.vue';
import { useExportLocalConfigStore } from 'aarc-core/app/localConfig/exportLocalConfig';

const { bgOpacity } = storeToRefs(useRenderOptionsStore())
const { bgRefImage, grid } = storeToRefs(useExportLocalConfigStore())
</script>

<template>
<ConfigSection :title="'其他设置'">
<table class="fullWidth"><tbody>
    <tr>
        <td>背景<br/>透明</td>
        <td>
            <input v-model.number="bgOpacity" type="range" :min="0" :max="1" :step="0.1"/>
            <div>{{ bgOpacity }}</div>
        </td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote">jpg不支持透明背景，请使用其他格式</td>
    </tr>
    <tr>
        <td>导出<br/>参考图</td>
        <td>
            <input v-model="bgRefImage" type="checkbox"/>
        </td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote">
            请确保勾选“背景参考图”中的“用于导出”<br/>
            如果导出效果异常，请检查“位置偏移”中的设置是否将图片位置完全约束<br/>
            <div v-if="bgRefImage" class="smallNoteVital">
                警告：会显著增大导出文件尺寸
            </div>
        </td>
    </tr>
    <tr>
        <td>导出<br/>网格线</td>
        <td>
            <select v-model="grid.layer">
                <option value="none">关</option>
                <option value="under">底层</option>
                <option value="over">顶层</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>网格<br/>等级</td>
        <td>
            <select v-model.number="grid.level">
                <option :value="1">1级</option>
                <option :value="2">2级</option>
                <option :value="3">3级</option>
                <option :value="4">4级</option>
                <option :value="5">5级</option>
            </select>
        </td>
    </tr>
</tbody></table>
</ConfigSection>
</template>

<style lang="scss" scoped>
// TODO: 改为统一的“range+显示”组件
.rangeDisplay{
    margin-top: -10px;
    font-size: 12px;
    color: #999;
    text-align: center;
}
</style>