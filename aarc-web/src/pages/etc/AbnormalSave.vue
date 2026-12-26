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
import { mySavesName } from '@/pages/saves/routes/routesNames';
</script>

<template>
    <div class="derive-page abnormal-save">
        <header class="hero">
            <span class="hero-icon">⚠️</span>
            <h1 class="hero-title">存档异常数据问题说明</h1>
            <p class="hero-desc">
                近日，一些存档出现非所有者保存失败的问题，如果你或你的朋友遇到了类似问题，以下是原因说明和解决方案。
            </p>
        </header>

        <section class="section">
            <div class="alert-card">
                <span class="alert-icon">🔍</span>
                <div class="alert-text">
                    <p>
                        本系统会为<b>非所有者</b>的保存生成改动记录（用于编辑历史回溯）。生成改动记录时，
                        存档数据必须符合程序约定的结构——一旦混入了不应存在的字段，改动记录生成失败，本次保存就会被拒绝。
                    </p>
                    <p>
                        异常数据通常有两个来源：<b>手动修改了导出的工程文件（JSON）</b>，或<b>从其他工具导入存档</b>时带入了本系统不认识的内容。
                        只要存档里还残留着异常数据，所有非所有者的保存都会持续失败。
                    </p>
                </div>
            </div>
        </section>

        <section class="section">
            <h2 class="section-title">存档所有者应该怎么做</h2>
            <div class="docs-card">
                <ol class="step-list">
                    <li>
                        打开问题存档，进入编辑器，展开右侧设置栏的<b>“杂项”</b>分组；
                    </li>
                    <li>
                        找到<b>“修复存档（清除异常字段）”</b>——下方会自动列出当前存档中所有无法识别的字段（如
                        <code>points[3].key</code>、<code>config.snapRayAnglesFoo</code>）；
                    </li>
                    <li>
                        确认后点<b>“执行”</b>，这些异常字段和形状异常的车站连线会被清除；
                    </li>
                    <li>
                        <b>保存存档</b>，使修复结果写回服务器。
                    </li>
                </ol>
                <p class="docs-text">
                    只有所有者的保存不经过改动记录机制，因此这一修复<b>需要存档所有者亲自操作并保存</b>；
                    修复保存成功后，其他获得编辑权的用户即可正常保存。
                </p>
            </div>
        </section>

        <section class="section">
            <h2 class="section-title">导入处的漏洞以及补上</h2>
            <div class="tip-card">
                <span class="tip-icon">🛠️</span>
                <div class="tip-text">
                    <p>
                        此次问题的暴露也揭示了<b>“导入工程文件”环节长期缺少数据检查</b>的漏洞：
                        异常数据可以借导入直接进入存档，潜伏起来，直到某位非所有者尝试保存时才爆发。
                    </p>
                    <p>
                        该漏洞已补上：现在导入工程文件时，系统会先检查数据结构。若发现无法识别的数据，
                        会弹出提示<b>“当前存档内存在无法识别的数据，导入时需要剔除”</b>，
                        可选择<b>“剔除并导入”</b>（自动清除异常字段后再导入）或<b>“取消</b>导入”。
                    </p>
                </div>
            </div>
        </section>

        <section class="section">
            <div class="docs-card">
                <p class="docs-text" style="text-align: center;">
                    <RouterLink :to="{ name: mySavesName }">
                        <button>前往“我的作品”</button>
                    </RouterLink>
                </p>
                <p class="docs-text">
                    如果你的存档出现了“非所有者保存失败”的情况，请提醒存档所有者按上述步骤处理；
                    处理过程中遇到问题，或处理后仍无法保存，请加qq交流群 962984700 并私聊群主。
                </p>
            </div>
        </section>
    </div>
</template>

<style scoped lang="scss">
@use './styles/derive-intro-pages.scss';

.abnormal-save {
    .hero {
        margin-bottom: 18px;

        .hero-icon {
            display: inline-block;
            font-size: 2.4rem;
            margin-bottom: 8px;
        }
    }

    .section {
        margin-bottom: 18px;
    }

    .alert-card {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        padding: 14px 18px;
        border: 1px solid #fbbf24;
        border-left: 4px solid #f59e0b;
        border-radius: 12px;
        background: #fffbeb;

        .alert-icon {
            font-size: 1.4rem;
            line-height: 1.6;
            flex-shrink: 0;
        }

        .alert-text {
            margin: 0;
            color: #78350f;
            font-size: 1rem;

            p {
                margin: 0 0 8px;

                &:last-child {
                    margin-bottom: 0;
                }
            }

            code {
                padding: 2px 8px;
                border-radius: 6px;
                background: #fef3c7;
                border: 1px solid #fde68a;
                font-family: Consolas, Monaco, monospace;
                font-size: 0.92em;
                color: #92400e;
                vertical-align: bottom;
            }
        }
    }

    .tip-card {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        padding: 14px 18px;
        border: 1px solid #93c5fd;
        border-left: 4px solid #3b82f6;
        border-radius: 12px;
        background: #eff6ff;

        .tip-icon {
            font-size: 1.4rem;
            line-height: 1.6;
            flex-shrink: 0;
        }

        .tip-text {
            margin: 0;
            color: #1e3a8a;
            font-size: 1rem;

            p {
                margin: 0 0 8px;

                &:last-child {
                    margin-bottom: 0;
                }
            }

            b {
                color: #1d4ed8;
            }
        }
    }

    .docs-card {
        padding: 14px 18px;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        background: #f9fafb;

        .step-list {
            margin: 0 0 10px;
            padding-left: 20px;

            li {
                margin-bottom: 8px;
                color: #1f2937;
            }
        }

        .docs-text {
            margin: 0 0 10px;
            color: #4b5563;

            &:last-child {
                margin-bottom: 0;
            }

            code {
                padding: 2px 8px;
                border-radius: 6px;
                background: #eef2f7;
                border: 1px solid #e5e7eb;
                font-family: Consolas, Monaco, monospace;
                font-size: 0.92em;
                color: #1f2937;
                vertical-align: bottom;
            }
        }
    }
}
</style>
