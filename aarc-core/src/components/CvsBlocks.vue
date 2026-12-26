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
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs';
import { storeToRefs } from 'pinia';
import { computed, CSSProperties } from 'vue';

const props = defineProps<{
    canvasIdPrefix:string,
    cvsClassName?:'mainCvs'|'activeCvs',
    insnif?:boolean
    invisible?:boolean
}>()
const classes = computed(()=>{
    const res:string[] = []
    if(props.cvsClassName)
        res.push(props.cvsClassName)
    if(props.insnif)
        res.push('insnif')
    if(props.invisible)
        res.push('invisible')
    return res
})
const cvsBlocksControlStore = useCvsBlocksControlStore()
const { blocksControl } = storeToRefs(cvsBlocksControlStore)
const blocks = computed<{id:string, styles:CSSProperties, w:number, h:number, key:number}[]>(()=>{
    return blocksControl.value.map(x=>{
        const styles:CSSProperties = {
            width: `${x.widthRatio*100}%`,
            height: `${x.heightRatio*100}%`,
            left: `${x.leftRatio*100}%`,
            top: `${x.topRatio*100}%`
        }
        return{
            id: `${props.canvasIdPrefix}${x.idx}`,
            styles,
            w: x.canvasWidth,
            h: x.canvasHeight,
            key:x.key
        }
    })
})
</script>

<template>
    <canvas v-for="b in blocks" :id="b.id" :style="b.styles" :key="b.key"
        :width="b.w" :height="b.h"
        :class="classes"></canvas>
</template>

<style scoped lang="scss">
canvas {
    width: 100%;
    height: 100%;
    position: absolute;
    inset: 0px;
    transition-timing-function: linear;
}
.mainCvs{
    transition-timing-function: cubic-bezier(0, 0.9, 0, 0.9);//出现地越快越好
    &.insnif{
        transition-timing-function: cubic-bezier(0.9, 0, 0.9, 0);//消失地越慢越好
        opacity: 0.4;
    }
}
.activeCvs{
    transition: 0s;//瞬间出现
    &.invisible{
        transition: 0.15s;
        transition-timing-function: cubic-bezier(0.5, 0, 0.5, 0);//慢速消失
        opacity: 0;
    }
}
</style>