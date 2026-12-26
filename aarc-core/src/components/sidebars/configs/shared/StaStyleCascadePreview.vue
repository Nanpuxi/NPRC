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
import { StaCascadePreview } from 'aarc-core/models/cvs/staStyle/cascadeDescribe';

/**
 * 级联预览（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.2/§7.3）：
 * 渲染 describeStaStyleCascade 的纯数据产物——各级链摘要（含归属者/认领范围/
 * 候选与优先级/附注）、点级感染态与内置 default 兜底固定项。组件不做任何决议
 */

defineProps<{ preview: StaCascadePreview }>()

function spreadLabel(spread: 'cluster' | 'link'): string {
    return spread === 'cluster' ? '团内' : '点连接'
}
</script>

<template>
<div class="cascadePreview">
    <div class="previewTitle">本层未接管的渲染将依次交由：</div>
    <div v-if="preview.infection.length > 0" class="infection">
        <div v-for="inf in preview.infection" :key="inf.name">
            ⚠ 本点正被「{{ inf.name }}」传染接管（范围：{{ spreadLabel(inf.spread) }}）
        </div>
    </div>
    <div class="previewLevels">
        <div v-for="lv in preview.levels" :key="lv.level" class="previewLevel" :class="{ cutOff: lv.cutOff }">
            <div class="levelHead">
                <span class="levelLabel">{{ lv.label }}</span>
                <span v-if="lv.ownerName" class="levelOwner">「{{ lv.ownerName }}」</span>
                <span v-if="lv.set && !lv.scopeFull" class="levelScope">
                    仅接管：{{ lv.scopeSummary.join('、') || '（无）' }}
                </span>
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
            <template v-for="item in lv.items" :key="'w-' + item.key">
                <div v-for="(w, wi) in item.warnings" :key="wi" class="levelWarning">⚠ {{ w }}</div>
            </template>
            <div v-if="lv.candidates" class="levelCandidates">
                线路级候选：<span v-for="(c, ci) in lv.candidates" :key="c.name">
                    <span v-if="ci > 0"> / </span>
                    <span :class="{ effective: c.effective, noChain: !c.hasChain }">
                        {{ c.name }}（优先级 {{ c.priority }}<template v-if="c.effective">，生效</template><template v-else-if="!c.hasChain">，未设链</template>）
                    </span>
                </span>
            </div>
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
    .infection{
        color: #856404;
        background-color: #fff3cd;
        border: 1px solid #e0a800;
        border-radius: 6px;
        padding: 3px 6px;
        line-height: 1.6;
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
        .levelWarning{
            color: #c22;
        }
        .levelCandidates{
            color: #666;
            .effective{
                color: #2a7;
                font-weight: bold;
            }
            .noChain{
                color: #999;
            }
        }
        .levelNote{
            color: #888;
        }
    }
}
</style>
