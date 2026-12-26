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
import { useTemplateRef } from 'vue';
import SideBar from '../common/SideBar.vue';
import { enableContextMenu, disableContextMenu } from 'aarc-core/utils/eventUtils/contextMenu';
import TextTagConfig from './configs/TextTagConfig.vue';
import LineGroupConfig from './configs/LineGroupConfig.vue';
import LineStylesConfig from './configs/LineStylesConfig.vue';
import EditorConfig from './configs/EditorConfig.vue';
import FaqAsConfig from './configs/FaqAsConfig.vue';
import TextTagIconConfig from './configs/TextTagIconConfig.vue';
import PinyinConvertConfig from './configs/PinyinConvertConfig.vue';
import SaveConfigReuse from './configs/SaveConfigReuse.vue';
import CloudSvgConfig from './configs/CloudSvgConfig.vue';
import BgRefImageConfig from './configs/BgRefImageConfig.vue';
import FontConfig from './configs/FontConfig.vue';
import PatternsConfig from './configs/PatternsConfig.vue';
import LineWidthMappedConfig from './configs/LineWidthMappedConfig.vue';
import CarpetConfig from './configs/CarpetConfig.vue';
import TerrainSmoothConfig from './configs/TerrainSmoothConfig.vue';
import EtcConfig from './configs/EtcConfig.vue';
import FreeSegmentConfig from './configs/FreeSegmentConfig.vue';
import ColorsConfig from './configs/ColorsConfig.vue';
import DataSourcesConfig from './configs/DataSourcesConfig.vue';
import StaStylesConfig from './configs/StaStylesConfig.vue';
import TagStylesConfig from './configs/TagStylesConfig.vue';
import AboutConfig from './configs/AboutConfig.vue';

const sidebar = useTemplateRef('sidebar')
defineExpose({
    comeOut: ()=>{sidebar.value?.extend()},
    fold: ()=>{sidebar.value?.fold()}
})
</script>

<template>
<SideBar ref="sidebar" @extend="enableContextMenu()" @fold="disableContextMenu()" :enforce-y-scroll="true">
<LineStylesConfig></LineStylesConfig>

<LineGroupConfig></LineGroupConfig>

<LineWidthMappedConfig></LineWidthMappedConfig>

<CarpetConfig></CarpetConfig>

<TerrainSmoothConfig></TerrainSmoothConfig>

<TextTagConfig></TextTagConfig>

<TextTagIconConfig></TextTagIconConfig>

<PatternsConfig></PatternsConfig>

<FontConfig></FontConfig>

<ColorsConfig></ColorsConfig>

<EditorConfig></EditorConfig>

<PinyinConvertConfig></PinyinConvertConfig>

<BgRefImageConfig></BgRefImageConfig>

<DataSourcesConfig></DataSourcesConfig>

<StaStylesConfig></StaStylesConfig>

<TagStylesConfig></TagStylesConfig>

<CloudSvgConfig></CloudSvgConfig>

<SaveConfigReuse></SaveConfigReuse>

<FaqAsConfig></FaqAsConfig>

<FreeSegmentConfig></FreeSegmentConfig>

<EtcConfig></EtcConfig>

<AboutConfig></AboutConfig>

</SideBar>
</template>