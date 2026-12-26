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
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { Line } from 'aarc-core/models/save';
import { useLineStateStore } from 'aarc-core/models/stores/saveDerived/state/lineStateStore';
import { computed, ref } from 'vue';

const props = defineProps<{
    line?:Line,
    withStaDefault?:boolean,
    lineCalled:string,
    ptCalled:string
}>()

const lineStateStore = useLineStateStore();
const lineColor = computed<string|undefined>(()=>{
    if(props.line)
        return lineStateStore.getLineActualColor(props.line)
})

const withSta = ref<boolean>(props.withStaDefault)
function withStaReturnToDefault(){
    withSta.value = props.withStaDefault
}
const emit = defineEmits<{
    (e:'abort'):void
    (e:'exe', withSta:boolean):void
}>()
</script>

<template>
    <Prompt v-if="line" :bg-click-close="true" @close="emit('abort')">
        <div class="promptDel">
            <div class="promptDeltitle">
                确定删除
                <span :style="{color: lineColor}">{{ line.name || '无名'+lineCalled }}</span>
            </div>
            <div class="promptDelSta">
                <input type="checkbox" v-model="withSta"/> 同时删除其{{ ptCalled }}
            </div>
            <div class="promptDelBtns">
                <button class="minor" @click="emit('abort'); withStaReturnToDefault()">取消</button>
                <button class="danger" @click="emit('exe', withSta); withStaReturnToDefault()">确认删除</button>
            </div>
        </div>
    </Prompt>
</template>

<style scoped lang="scss">
.promptDel{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    .promptDelTitle{
        text-align: center;
        font-size: 18px;
        font-weight: bold;
    }
    .promptDelSta, .promptDelBtns{
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 15px;
    }
    .promptDelSta{
        color: gray;
        gap: 5px;
    }
}
</style>