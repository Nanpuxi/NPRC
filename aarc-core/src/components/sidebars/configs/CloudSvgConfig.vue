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
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import ConfigSection from './shared/ConfigSection.vue';
import { storeToRefs } from 'pinia';
import { renderAndUploadCloudSvg, hasCloudSvgUploader } from 'aarc-core/models/save/cloudSvgOps';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { getCurrentSaveIdNum } from 'aarc-core/models/save/currentSaveId';
import { getCoreConfig } from 'aarc-core/app/coreConfig';
import copy from 'copy-to-clipboard'

const saveStore = useSaveStore()
const { save } = storeToRefs(saveStore)
const { showPop } = useUniqueComponentsStore()
const cloudSvgEnabled = hasCloudSvgUploader()

if (cloudSvgEnabled && save.value) {
    save.value.meta ??= {}
    save.value.meta.autoUpdateCloudSvg ??= {}
    save.value.meta.autoUpdateCloudSvg.enabled ??= false
}

async function manualUpdate() {
    const saveId = getCurrentSaveIdNum()
    if (saveId === undefined) {
        showPop('无法获取当前存档ID', 'failed')
        return
    }
    const res = await renderAndUploadCloudSvg(saveId)
    if (res)
        showPop('云端SVG已更新', 'success')
}

async function copyShareLink() {
    const saveId = getCurrentSaveIdNum()
    if (saveId === undefined) {
        showPop('无法获取当前存档ID', 'failed')
        return
    }
    const baseUrl = getCoreConfig().apiUrlBase
    const shareUrl = `${(baseUrl || window.location.origin).replace(/\/$/, '')}/save-svg/${saveId}.svg`
    const success = await copy(shareUrl)
    if (success)
        showPop('已复制到剪切板', 'success')
    else
        showPop('复制失败，请改用正规浏览器', 'failed')
}
</script>

<template>
<ConfigSection :title="'云端SVG'" v-if="cloudSvgEnabled">
    <table class="fullWidth"><tbody>
        <tr>
            <td colspan="2">
                <button class="ok" @click="manualUpdate">手动更新</button>
            </td>
        </tr>
        <tr>
            <td colspan="2">
                <button @click="copyShareLink">复制线路图分享链接</button>
            </td>
        </tr>
        <tr>
            <td>保存时自动更新</td>
            <td>
                <input
                    v-if="save?.meta.autoUpdateCloudSvg"
                    v-model="save.meta.autoUpdateCloudSvg.enabled"
                    type="checkbox"/>
            </td>
        </tr>
        <tr>
            <td colspan="2" class="explain">
                开启后，每次保存存档时会自动生成并上传最新SVG到云端，可通过固定URL在img标签中引用。
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
</template>
