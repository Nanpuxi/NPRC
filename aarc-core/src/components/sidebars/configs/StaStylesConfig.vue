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
import { uploadStaStyleAsResource } from 'aarc-core/models/save/staStyleResourceOps';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { useStaStyleStore } from 'aarc-core/models/stores/staStyleStore';
import { getStaStyle, staStyleRegistryKeyOf } from 'aarc-core/models/cvs/staStyle/registry';
import { drawStaStyleAvatar, staStyleAvatarSize } from 'aarc-core/models/cvs/staStyle/avatar';
import { staScopeCheckboxDefs } from 'aarc-core/models/cvs/staStyle/scope';
import { StaStyleScope, StaStyleSpread } from 'aarc-core/models/config';
import { computed } from 'vue';
import StyleScriptResourceConfig from './shared/StyleScriptResourceConfig.vue';
import { StyleScriptResourceConfigSpec } from './shared/styleScriptResourceConfig';

// 车站样式配置面板：面板逻辑与文字标签样式同构，共享于
// shared/StyleScriptResourceConfig.vue，本壳只注入差异（存档字段/链配置/store/头像/上传/文案）
const configStore = useConfigStore()
const spec: StyleScriptResourceConfigSpec = {
    kindLabel: '车站样式',
    clusterBadges: true,
    introNote: '自定义车站渲染样式的脚本（沙箱中运行）\n可经"数据源"栏目订阅他人的样式资源',
    chainNote: '为什么可以选多个：样式可以各管一部分（如一个只画换乘站，另一个只画单线站），组合出叠加效果。\n顺序即优先级：渲染每个车站/换乘团/链接时从上到下依次询问，靠前的样式先接管；\n它不画的单元交给下一个，都不画的由内置默认兜底。',
    avatarNote: '资源头像：固定预览存档整帧渲染，上传时作为缩略图',
    fileType: 'staStyle',
    dataSourceType: 'staStyles',
    listEntries: s => s.staStyles,
    ensureEntries: s => (s.staStyles ??= []),
    chain: computed({
        get: () => configStore.config.staStyleChain ?? [],
        set: v => { configStore.config.staStyleChain = v }
    }),
    store: useStaStyleStore(),
    registryKeyOf: staStyleRegistryKeyOf,
    avatarSize: staStyleAvatarSize,
    drawAvatar: drawStaStyleAvatar,
    upload: uploadStaStyleAsResource,
    paramDeclsOf: key => getStaStyle(key).paramDecls,
    paramsOf: key => configStore.config.staStyleParams[key],
    setParams: (key, v) => {
        if (v && Object.keys(v).length > 0)
            configStore.config.staStyleParams[key] = v
        else
            delete configStore.config.staStyleParams[key]
    },
    // 单元类别作用域勾选（2026-11-04，config.staStyleChainScopes）：
    // 取消勾选的类别该样式不认领，顺延给链上下一样式；勾选态不落库（缺省 = 勾选）。
    // 写入整体换外层引用（级联 memo 的失效约定，见 cascadeRuntime 模块注释）
    chainScopes: {
        defs: staScopeCheckboxDefs,
        get: key => configStore.config.staStyleChainScopes[key],
        set: (key, scopeKey, v) => {
            const scopes = { ...configStore.config.staStyleChainScopes }
            const cur: StaStyleScope = { ...(scopes[key] ?? {}) }
            const k = scopeKey as keyof StaStyleScope
            if (v)
                delete cur[k]
            else
                cur[k] = false
            if (Object.keys(cur).length > 0)
                scopes[key] = cur
            else
                delete scopes[key]
            configStore.config.staStyleChainScopes = scopes
        }
    },
    // 传染性三态（2026-11-10 批次 C，config.staStyleChainSpread，leveled-chains.md §4.4）：
    // 团归属竞争的获胜者对本团/连通分量内其他单元的接管范围；缺省 'off' 不落库
    chainSpread: {
        get: key => configStore.config.staStyleChainSpread[key] ?? 'off',
        set: (key, v: StaStyleSpread) => {
            const spread = { ...configStore.config.staStyleChainSpread }
            if (v === 'off')
                delete spread[key]
            else
                spread[key] = v
            configStore.config.staStyleChainSpread = spread
        }
    }
}
</script>

<template>
<StyleScriptResourceConfig :spec="spec" />
</template>
