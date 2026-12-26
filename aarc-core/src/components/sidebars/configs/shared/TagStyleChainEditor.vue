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
import { computed, ref } from 'vue';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useEnvStore } from 'aarc-core/models/stores/envStore';

/**
 * 轻量文字标签样式链编辑器（2026-11-29，标签样式级联，docs/diy-tag-style/
 * README.md "级联"小节）：线路/线路组两处的本级链编辑共用。与车站样式的
 * StaStyleChainEditor 同构但更简单——标签渲染单元只有"单条标签"一种，
 * 无单元类别作用域与传染性开关。直接改写 target 的链字段，所有写入以
 * "换引用"方式进行（级联 memo 的失效约定，见 tagStyle/cascade.ts），
 * 随后触发整帧重绘；beforeAdd 插槽供宿主注入"样式参数"入口
 */

interface TagChainTarget {
    tagStyleChain?: string[]
}
const props = defineProps<{ target: TagChainTarget }>()
const saveStore = useSaveStore()
const envStore = useEnvStore()

const chainKeys = computed(() => props.target.tagStyleChain ?? [])

function chainNameOf(key: string): string {
    if(key === 'default')
        return '默认样式（不再沿用下级）'
    const id = Number(key.replace(/^res:/, ''))
    const entry = saveStore.save?.tagStyles?.find(x => x.id === id)
    return entry?.name || `样式#${id}`
}
function applyChain(next: string[]) {
    props.target.tagStyleChain = next.length > 0 ? next : undefined
    envStore.rerender()
}
function addToChain(key: string) {
    if(!key)
        return
    applyChain([...chainKeys.value, key])
}
function removeFromChain(idx: number) {
    const arr = [...chainKeys.value]
    arr.splice(idx, 1)
    applyChain(arr)
}
function moveChainItemUp(idx: number) {
    if(idx <= 0)
        return
    const arr = [...chainKeys.value]
    const [x] = arr.splice(idx, 1)
    arr.splice(idx - 1, 0, x)
    applyChain(arr)
}
// 可选样式 = 未入链的存档条目 + 'default'（2026-12-08 级联截断符：入链即
// "级联到此为止"，更低级不再顺延，由内置默认样式兜底——用于"全局/上级设了
// 自定义样式，但本单元要回落默认"的场景）
const addableOptions = computed(() => {
    const inChain = new Set(chainKeys.value)
    const opts: { key: string, name: string }[] = []
    if(!inChain.has('default'))
        opts.push({ key: 'default', name: '默认样式（不再沿用下级）' })
    for(const s of saveStore.save?.tagStyles ?? []) {
        const key = `res:${s.id}`
        if(!inChain.has(key))
            opts.push({ key, name: s.name || '未命名' })
    }
    return opts
})
const chainAddPick = ref('')
function onChainAdd() {
    addToChain(chainAddPick.value)
    chainAddPick.value = ''
}
// 存档中是否还有可用的自定义标签样式（含数据源托管条目）；
// 一个都没有时宿主只显示引导文案
const hasAnyStyles = computed(() => (saveStore.save?.tagStyles?.length ?? 0) > 0)
</script>

<template>
<div class="tagChainEditor">
    <div v-if="!hasAnyStyles" class="chainEmpty">请先添加文本标签样式以在此处使用</div>
    <template v-else>
    <div class="chainList">
        <div v-for="(key, i) in chainKeys" :key="key" class="chainItem">
            <div class="chainItemMain">
                <span class="chainName">{{ chainNameOf(key) }}</span>
                <button v-if="i !== 0" class="lite" @click="moveChainItemUp(i)">上移</button>
                <button class="lite cancel" @click="removeFromChain(i)">移除</button>
            </div>
        </div>
        <div v-if="chainKeys.length === 0" class="chainEmpty">未设置，顺延给下级</div>
    </div>
    <!-- 宿主可选注入（如线/组级的"样式参数"入口），位于添加 select 正上方 -->
    <slot name="beforeAdd" />
    <div class="chainAdd">
        <select v-model="chainAddPick" @change="onChainAdd">
            <option value="" disabled>+添加使用的标签样式</option>
            <option v-for="o in addableOptions" :key="o.key" :value="o.key">{{ o.name }}</option>
        </select>
    </div>
    </template>
</div>
</template>

<style scoped lang="scss">
.tagChainEditor{
    display: flex;
    flex-direction: column;
    gap: 6px;
    .chainList{
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .chainItem{
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 3px 6px;
        border-radius: 6px;
        background-color: #e4e4e4;
        .chainItemMain{
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            font-size: 13px;
            button{
                font-size: 13px;
                flex-shrink: 0;
                padding: 1px 3px;
                border: 1px solid #bbb;
                border-radius: 8px;
                background-color: #f6f6f6;
                color: #555;
                &:hover{
                    background-color: #eaeaea;
                    text-decoration: none;
                }
                &.cancel{
                    color: #c0504d;
                }
            }
        }
        .chainName{
            flex-grow: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }
    .chainEmpty{
        font-size: 12px;
        color: #999;
        text-align: center;
    }
    .chainAdd select{
        width: 100%;
        // SideBar 对所有 select 有 max-width:190px + ellipsis 的 :deep 限制——
        // 本下拉需要吃满容器宽度（否则框偏左、长文案被省略号截断）
        max-width: none;
        margin: 5px 0;  // 全局 select 规则带 5px 左右 margin，与 width:100% 叠加会右溢
        text-align: center;
        text-align-last: center;  // Firefox 的 select 闭合态只认 text-align-last
    }
}
</style>
