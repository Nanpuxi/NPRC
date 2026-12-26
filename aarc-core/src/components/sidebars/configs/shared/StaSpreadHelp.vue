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
import { ref } from 'vue';
import Prompt from 'aarc-core/components/common/Prompt.vue';

/**
 * “传染”三态的说明按钮 + 弹窗（2026-11-13）：
 * StaStyleChainEditor（点/线/组级链编辑器）与 StyleScriptResourceConfig
 * （全局样式面板）的“传染”行共用；文案与 scope.ts 的 staSpreadOptions 悬停说明同源
 */
const show = ref(false)
</script>

<template>
<button class="lite spreadHelpBtn" title="什么是“传染”？" @click="show = true">?</button>
<Prompt v-if="show" :bg-click-close="true" @close="show = false">
    <div class="spreadHelpModal">
        <div class="spreadHelpTitle">“传染”是什么？</div>
        <div class="spreadHelpBody">
            <p>样式链上每个样式都可以配置“传染”：当它接管一个<b>车站团</b>时，
                是否把管辖范围扩散到与之相关联的其他部分。默认“关”，即不扩散。</p>
            <p><b>关</b>：只接管赢得的车站团本身；团内各成员站的点级绘制仍按各自的级联决定。</p>
            <p><b>团内</b>：接管整个团——团内所有成员站的点级绘制与站名也由该样式统一负责。</p>
            <p><b>点连接</b>：进一步沿“车站连线”扩散，
                接管整个连通区域内的所有车站团、成员站与连线。<br/>
                其中的虚线(原)与虚线(覆)<b>不参与</b>扩散：既不把两侧连成一片，
                自身也不会被接管；粗线、细线与“车站团”型连线均参与。</p>
            <p>传染只影响“接管范围”，不改变级联顺序：未被该样式认领的部分
                仍按 点 → 线路 → 线路组 → 全局 的顺序顺延。</p>
        </div>
        <div class="spreadHelpOps">
            <button class="ok" @click="show = false">完成</button>
        </div>
    </div>
</Prompt>
</template>

<style scoped lang="scss">
.spreadHelpBtn{
    flex-shrink: 0;
    padding: 1px 7px;
    border-radius: 50%;
    font-size: 12px;
}
.spreadHelpModal{
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 70vw;
    max-width: 480px;
    .spreadHelpTitle{
        font-weight: bold;
        font-size: 14px;
        text-align: center;
    }
    .spreadHelpBody{
        font-size: 13px;
        color: #444;
        display: flex;
        flex-direction: column;
        gap: 6px;
        p{
            margin: 0;
        }
    }
    .spreadHelpOps{
        display: flex;
        justify-content: center;
    }
}
</style>
