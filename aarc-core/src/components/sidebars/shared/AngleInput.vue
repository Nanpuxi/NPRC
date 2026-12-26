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
import { computed } from 'vue';

// 父组件通过 v-model 提供/读取弧度制数值，UI 显示角度制
const radians = defineModel<number>({ default: 0 })

const round2 = (v: number) => Math.round(v * 100) / 100

const degrees = computed<number>({
    get: () => round2((radians.value ?? 0) * 180 / Math.PI),
    set: (v) => {
        radians.value = round2(v) * Math.PI / 180
    }
})
</script>

<template>
    <div class="angle-input">
        <input class="angle-num"
            type="number"
            v-model.number="degrees"
            min="-180"
            max="180"
            step="5"
        />
        <input
            type="range"
            v-model.number="degrees"
            min="-180"
            max="180"
            step="5"
        />
    </div>
</template>

<style scoped lang="scss">
.angle-input {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 190px;
    margin: 0px auto;

    input {
        margin: 0px;
        width: 160px;
        font-size: 15px;
        box-sizing: border-box;
    }
    .angle-num {
        width: 80px;
    }
}
</style>
