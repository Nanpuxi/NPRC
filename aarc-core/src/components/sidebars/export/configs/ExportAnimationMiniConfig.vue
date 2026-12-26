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
import Notice from 'aarc-core/components/common/Notice.vue';

const { animationMini } = storeToRefs(useExportLocalConfigStore())
const limits = ANIMATED_EXPORT_LIMITS
</script>

<template>
<ConfigSection :title="'略缩图动画'">
<table class="fullWidth"><tbody>
    <tr>
        <td style="width: 120px;">
            间隔 (毫秒)
        </td>
        <td>
            <input v-model.number="animationMini.interval" type="number" :min="limits.interval.min" :max="limits.interval.max" step="100"/>
        </td>
    </tr>
    <tr>
        <td>
            文件格式
        </td>
        <td>
            <select v-model="animationMini.fileFormat">
                <option value="gif">GIF</option>
                <option value="png">PNG(不推荐)</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>
            隐藏未开通
        </td>
        <td>
            <input v-model="animationMini.hideNotOpened" type="checkbox"/>
        </td>
    </tr>
    <tr>
        <td>
            边长
        </td>
        <td>
            <select v-model.number="animationMini.mini.sideLength">
                <option v-for="size in limits.sideLength.options" :key="size" :value="size">{{ size }} 像素</option>
            </select>
        </td>
    </tr>
    <tr v-if="animationMini.mini.sideLength >= 1024">
        <td colspan="2">
            <Notice :type="'warn'">
                选择 1024 以上时，时间和内存消耗会显著提升，可能用时很久，可能爆内存（尤其是移动端）
            </Notice>            
        </td>
    </tr>
    <tr>
        <td>
            线宽
        </td>
        <td>
            <input v-model.number="animationMini.mini.lineWidth" type="range" :min="limits.lineWidth.min" :max="limits.lineWidth.max" step="1"/>
            <div class="rangeValue">{{ animationMini.mini.lineWidth }}</div>
        </td>
    </tr>
</tbody></table>
</ConfigSection>
</template>
