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
import { TagCascadePreview } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe';

/**
 * 标签样式级联预览（2026-11-29，仿 StaStyleCascadePreview.vue）：渲染
 * describeTagStyleCascade 的纯数据产物——各级链摘要（含归属者/附注）与
 * 内置 default 兜底固定项。标签级联无 scope/传染性/多候选竞争，
 * 组件比车站样式版简单；组件不做任何决议
 */

defineProps<{ preview: TagCascadePreview }>()
</script>

<template>
<div class="cascadePreview">
    <div class="previewTitle">本层未接管的渲染将依次交由：</div>
    <div class="previewLevels">
        <div v-for="lv in preview.levels" :key="lv.level" class="previewLevel" :class="{ cutOff: lv.cutOff }">
            <div class="levelHead">
                <span class="levelLabel">{{ lv.label }}</span>
                <span v-if="lv.ownerName" class="levelOwner">「{{ lv.ownerName }}」</span>
            </div>
            <div v-if="lv.set" class="levelChain">
                <template v-for="(item, i) in lv.items" :key="item.key">
                    <span v-if="i > 0" class="chainArrow">→</span>
                    <span class="chainStyle" :class="{ unloaded: !item.loaded, ignored: item.ignored }">{{ item.name }}</span>
                </template>
            </div>
            <div v-else class="levelUnset">未设置，顺延</div>
            <div v-if="lv.cutsBelow" class="levelCut">含「默认样式」：级联到此为止，下级不再顺延</div>
            <div v-if="lv.cutOff" class="levelCut">已被上级「默认样式」截断，不参与级联</div>
            <div v-if="lv.note" class="levelNote">{{ lv.note }}</div>
        </div>
        <div class="previewLevel">
            <div class="levelHead">
                <span class="levelLabel">内置默认样式</span>
                <span class="levelScope">（兜底）</span>
            </div>
        </div>
    </div>
</div>
</template>

<style scoped lang="scss">
.cascadePreview{
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    .previewTitle{
        color: #888;
        text-align: center;
    }
    .previewLevels{
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .previewLevel{
        background-color: #f6f6f6;
        border: 1px dashed #bbb;
        border-radius: 6px;
        padding: 3px 6px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        &.cutOff{
            opacity: 0.55;
        }
        .levelHead{
            display: flex;
            align-items: baseline;
            gap: 4px;
            flex-wrap: wrap;
        }
        .levelLabel{
            color: #555;
            font-weight: bold;
        }
        .levelOwner{
            color: #333;
        }
        .levelScope{
            color: #888;
        }
        .levelChain{
            color: #333;
            word-break: break-all;
            .chainArrow{
                color: #999;
            }
            .chainStyle.unloaded{
                color: #c22;
            }
            .chainStyle.ignored{
                color: #999;
                text-decoration: line-through;
            }
        }
        .levelUnset{
            color: #999;
        }
        .levelCut{
            color: #a06a00;
        }
        .levelNote{
            color: #888;
        }
    }
}
</style>
