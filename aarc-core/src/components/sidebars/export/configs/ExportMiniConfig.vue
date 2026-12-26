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
import ConfigSection from '../../configs/shared/ConfigSection.vue';
import { storeToRefs } from 'pinia';
import { useExportLocalConfigStore } from 'aarc-core/app/localConfig/exportLocalConfig';
import { ANIMATED_EXPORT_LIMITS } from '../composables/useAnimatedExport';

const { miniImage } = storeToRefs(useExportLocalConfigStore())
const limits = ANIMATED_EXPORT_LIMITS
</script>

<template>
<ConfigSection :title="'略缩图'">
<table class="fullWidth"><tbody>
    <tr>
        <td style="width: 120px;">
            文件格式
        </td>
        <td>
            <select v-model="miniImage.fileFormat">
                <option value="png">PNG</option>
                <option value="webp">WEBP</option>
                <option value="jpeg">JPG</option>
                <option value="svg">SVG</option>
            </select>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <input v-model.lazy="miniImage.timeStr" placeholder="导出特定时间点"/>
        </td>
    </tr>
    <tr>
        <td colspan="2" class="smallNote" style="text-align: left;">
            可填写：2015（仅年份）<br/>
            或：2015-3（年-月）<br/>
            或：2015-3-15（年-月-日）
        </td>
    </tr>
    <tr>
        <td>
            隐藏未开通
        </td>
        <td>
            <input v-model="miniImage.hideNotOpened" type="checkbox"/>
        </td>
    </tr>
    <tr>
        <td>
            边长
        </td>
        <td>
            <select v-model.number="miniImage.sideLength">
                <option v-for="size in limits.sideLength.options" :key="size" :value="size">{{ size }} 像素</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>
            线宽
        </td>
        <td>
            <input v-model.number="miniImage.lineWidth" type="range" :min="limits.lineWidth.min" :max="limits.lineWidth.max" step="1"/>
            <div class="rangeValue">{{ miniImage.lineWidth }}</div>
        </td>
    </tr>
</tbody></table>
</ConfigSection>
</template>
