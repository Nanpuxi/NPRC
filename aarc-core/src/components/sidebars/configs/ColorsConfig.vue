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
import { configDefault, useConfigStore } from 'aarc-core/models/stores/configStore';
import ConfigSection from './shared/ConfigSection.vue';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { AuColorPicker } from '@aurouscia/au-color-picker';
import { useTemplateRef } from 'vue';
import { Config } from 'aarc-core/models/config';

const cs = useConfigStore()
const envStore = useEnvStore()
const pBg = useTemplateRef('pBg')
const pSta = useTemplateRef('pSta')
const pStaSub = useTemplateRef('pStaSub')
const pStaFill = useTemplateRef('pStaFill')
const pStaEx = useTemplateRef('pStaEx')
const pickers = [pBg, pSta, pStaSub, pStaFill, pStaEx]

function closeAllPickers(){
    for(const p of pickers){
        p.value?.closePanel()
    }
}
function recover(){
    const obj:Partial<Config> = {
        bgColor: configDefault.bgColor,
        staNameColor: configDefault.staNameColor,
        staNameSubColor: configDefault.staNameSubColor,
        ptStaFillColor: configDefault.ptStaFillColor,
        ptStaExchangeLineColor: configDefault.ptStaExchangeLineColor
    }
    Object.assign(cs.config, obj)
    envStore.rerender([], [])
}
function setToDark(){
    const obj:Partial<Config> = {
        bgColor: '#222233',
        staNameColor: '#ffffff',
        staNameSubColor: '#dddddd',
        ptStaFillColor: '#111122',
        ptStaExchangeLineColor: '#aaaaaa'
    }
    Object.assign(cs.config, obj)
    envStore.rerender([], [])
}
</script>

<template>
<ConfigSection :title="'颜色设置'">
    <table class="fullWidth" @click="closeAllPickers"><tbody>
        <tr>
            <td colspan="2">
                <button @click="recover">恢复默认浅色</button>
                <button @click="setToDark">设为深色</button>
            </td>
        </tr>
        <tr>
            <td style="width: 76px;">背景</td>
            <td>
                <AuColorPicker v-model="cs.config.bgColor" :pos="-120" ref="pBg"
                    @done="envStore.rerender([], [])"
                    :panel-click-stop-propagation="true" :entry-respond-delay="1">
                </AuColorPicker>
            </td>
        </tr>
        <tr>
            <td>主站名</td>
            <td>
                <AuColorPicker v-model="cs.config.staNameColor" :pos="-120" ref="pSta"
                    @done="envStore.rerender([], [])"
                    :panel-click-stop-propagation="true" :entry-respond-delay="1">
                </AuColorPicker>
            </td>
        </tr>
        <tr>
            <td>副站名</td>
            <td>
                <AuColorPicker v-model="cs.config.staNameSubColor" :pos="-120" ref="pStaSub"
                    @done="envStore.rerender([], [])"
                    :panel-click-stop-propagation="true" :entry-respond-delay="1">
                </AuColorPicker>
            </td>
        </tr>
        <tr>
            <td>站点填充</td>
            <td>
                <AuColorPicker v-model="cs.config.ptStaFillColor" :pos="-120" ref="pStaFill"
                    @done="envStore.rerender([], [])"
                    :panel-click-stop-propagation="true" :entry-respond-delay="1">
                </AuColorPicker>
            </td>
        </tr>
        <tr>
            <td>换乘描边</td>
            <td>
                <AuColorPicker v-model="cs.config.ptStaExchangeLineColor" :pos="-120" ref="pStaEx"
                    @done="envStore.rerender([], [])"
                    :panel-click-stop-propagation="true" :entry-respond-delay="1">
                </AuColorPicker>
            </td>
        </tr>
    </tbody></table>
</ConfigSection>
</template>

<style scoped lang="scss">
td{
    &:deep(.acp){
        margin: auto;
    }
}
</style>