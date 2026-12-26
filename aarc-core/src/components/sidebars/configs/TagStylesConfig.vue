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
import { uploadTagStyleAsResource } from 'aarc-core/models/save/tagStyleResourceOps';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { useTagStyleStore } from 'aarc-core/models/stores/tagStyleStore';
import { getTagStyle, tagStyleRegistryKeyOf } from 'aarc-core/models/cvs/tagStyle/registry';
import { drawTagStyleAvatar, tagStyleAvatarSize } from 'aarc-core/models/cvs/tagStyle/avatar';
import { computed } from 'vue';
import StyleScriptResourceConfig from './shared/StyleScriptResourceConfig.vue';
import { StyleScriptResourceConfigSpec } from './shared/styleScriptResourceConfig';

// 文字标签样式配置面板：面板逻辑与车站样式同构，共享于
// shared/StyleScriptResourceConfig.vue，本壳只注入差异（存档字段/链配置/store/头像/上传/文案）
const configStore = useConfigStore()
const spec: StyleScriptResourceConfigSpec = {
    kindLabel: '文本标签样式',
    introNote: '自定义文本标签绘制方式的脚本（沙箱中运行）\n可经"数据源"栏目订阅他人的样式资源',
    chainNote: '为什么可以选多个：样式可以各管一部分标签，组合出叠加效果。\n顺序即优先级：渲染每个标签时从上到下依次询问，靠前的样式先接管；\n它不画的标签交给下一个，都不画的由内置默认兜底。',
    avatarNote: '资源头像：固定样例场景渲染，上传时作为缩略图',
    fileType: 'tagStyle',
    dataSourceType: 'tagStyles',
    listEntries: s => s.tagStyles,
    ensureEntries: s => (s.tagStyles ??= []),
    chain: computed({
        get: () => configStore.config.tagStyleChain ?? [],
        set: v => { configStore.config.tagStyleChain = v }
    }),
    store: useTagStyleStore(),
    registryKeyOf: tagStyleRegistryKeyOf,
    avatarSize: tagStyleAvatarSize,
    drawAvatar: drawTagStyleAvatar,
    upload: uploadTagStyleAsResource,
    paramDeclsOf: key => getTagStyle(key).paramDecls,
    paramsOf: key => configStore.config.tagStyleParams[key],
    setParams: (key, v) => {
        if (v && Object.keys(v).length > 0)
            configStore.config.tagStyleParams[key] = v
        else
            delete configStore.config.tagStyleParams[key]
    }
}
</script>

<template>
<StyleScriptResourceConfig :spec="spec" />
</template>
