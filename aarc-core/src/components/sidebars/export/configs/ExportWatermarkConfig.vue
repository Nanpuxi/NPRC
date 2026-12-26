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
import { useExportLocalConfigStore } from 'aarc-core/app/localConfig/exportLocalConfig';
import ConfigSection from '../../configs/shared/ConfigSection.vue';
import { watch } from 'vue';
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher';
import { storeToRefs } from 'pinia';

const mainCvsDispatcher = useMainCvsDispatcher()
const store = useExportLocalConfigStore()
const { watermark:cfg } = storeToRefs(store)
watch(cfg, () => {
    configChangeHandler()
}, {deep:true})

let configApplyTimer = 0
function configChangeHandler(){
    clearTimeout(configApplyTimer)
    configApplyTimer = window.setTimeout(() => {
        mainCvsDispatcher.renderMainCvs({suppressRenderedCallback:true})
    }, 600)
}
</script>

<template>
<ConfigSection :title="'自定义水印'">
    <table v-if="cfg"><tbody>
        <tr>
            <td style="width: 70px;">启用导出</td>
            <td>
                <input v-model="cfg.enabled" type="checkbox">
            </td>
        </tr>
        <tr>
            <td>启用预览</td>
            <td>
                <input v-model="cfg.enabledPreview" type="checkbox">
            </td>
        </tr>
        <tr>
            <td>文字</td>
            <td>
                <input v-model="cfg.text" type="text">
            </td>
        </tr>
        <tr>
            <td>不透明度</td>
            <td>
                <input v-model="cfg.opacity" type="range" min="0" max="0.5" step="0.01">
                <input v-model="cfg.opacity" type="number" min="0" max="0.5" step="0.05">
            </td>
        </tr>
        <tr>
            <td>叠加模式</td>
            <td>
                <select v-model="cfg.coverMode">
                    <option :value="'under'">底部</option>
                    <option :value="'over'">顶部</option>
                </select>
            </td>
        </tr>
        <tr>
            <td>字体大小</td>
            <td>
                <input v-model="cfg.fontSize" type="range" min="50" max="500" step="50">
                <input v-model="cfg.fontSize" type="number" min="50" max="500" step="50">
            </td>
        </tr>
        <tr>
            <td>左右间隔</td>
            <td>
                <input v-model="cfg.xDist" type="range" min="0" max="1000" step="50">
                <input v-model="cfg.xDist" type="number" min="0" max="1000" step="50">
            </td>
        </tr>
        <tr>
            <td>上下间隔</td>
            <td>
                <input v-model="cfg.yDist" type="range" min="0" max="1000" step="50">
                <input v-model="cfg.yDist" type="number" min="0" max="1000" step="50">
            </td>
        </tr>
        <tr>
            <td>行偏移量</td>
            <td>
                <input v-model="cfg.xOffset" type="range" min="0" max="1000" step="50">
                <input v-model="cfg.xOffset" type="number" min="0" max="1000" step="50">
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <button class="minor" @click="store.watermarkReset">恢复默认值</button>
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
</template>

<style lang="scss" scoped>
input{
    width: 140px;
    margin-left: 0px;
    margin-right: 0px;
}
</style>