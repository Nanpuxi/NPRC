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
import { useRouter } from 'vue-router'
import { editorName } from '@/pages/editors/routes/routesNames'

const router = useRouter()

function createProject() {
    void router.push({ name: editorName, params: { saveId: 'local' } })
}
</script>

<template>
    <main class="localHome">
        <section class="welcome">
            <h1>AARC 线路图编辑器</h1>
            <p>纯前端运行，工程文件只保存在你的设备上。</p>
            <div class="actions">
                <button class="primary" @click="createProject">新建工程</button>
                <button @click="createProject">打开工程后导入 JSON</button>
            </div>
            <p class="hint">编辑完成后点击“保存”或“下载 JSON”，工程文件将直接下载到本地。</p>
        </section>
    </main>
</template>

<style scoped lang="scss">
.localHome {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px;
    box-sizing: border-box;
    background: linear-gradient(145deg, #f3f7fb, #fff 58%);
}

.welcome {
    width: min(620px, 100%);
    padding: 40px;
    box-sizing: border-box;
    border-radius: 18px;
    background: white;
    box-shadow: 0 16px 48px #163c5b1c;
    text-align: center;

    h1 {
        margin: 0 0 12px;
        color: #23465d;
        font-size: clamp(26px, 6vw, 40px);
    }

    p {
        color: #586d7b;
        line-height: 1.7;
    }
}

.actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
    margin: 28px 0 18px;

    button {
        min-height: 44px;
        padding: 0 20px;
        border: 1px solid #9aabb5;
        border-radius: 8px;
        background: white;
        color: #23465d;
        font-size: 16px;
        cursor: pointer;
    }

    .primary {
        border-color: #376e8b;
        background: #376e8b;
        color: white;
    }
}

.hint {
    margin-bottom: 0;
    font-size: 14px;
}
</style>
