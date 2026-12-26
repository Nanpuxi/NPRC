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
import { StaStyleScope, StaStyleSpread } from 'aarc-core/models/config';
import { staScopeCheckboxDefs, staSpreadOptions } from 'aarc-core/models/cvs/staStyle/scope';
import StaSpreadHelp from './StaSpreadHelp.vue';

/**
 * 轻量车站样式链编辑器（2026-11-10 批次 C，docs/diy-sta-style/leveled-chains.md §7.1）：
 * 点/线路/线路组三处的本级链编辑共用，与全局面板（StyleScriptResourceConfig）
 * 的链条目同构：上移/移除/添加 + 四 scope 勾选 + spread 三态。
 * 直接改写 target（save 对象）的链字段——所有写入以"换引用"方式进行
 * （级联 memo 的失效约定，见 cascadeRuntime 模块注释），随后触发整帧重绘。
 * 内置 default 条目没有 scope/spread 概念（恒兜底、不参与传染），不渲染其开关
 */

interface StaChainTarget {
    staStyleChain?: string[]
    staStyleChainScopes?: Record<string, StaStyleScope>
    staStyleChainSpread?: Record<string, StaStyleSpread>
}
const props = defineProps<{ target: StaChainTarget }>()
const saveStore = useSaveStore()
const envStore = useEnvStore()

const chainKeys = computed(() => props.target.staStyleChain ?? [])

function chainNameOf(key: string): string {
    if(key === 'default')
        return '默认样式（不再沿用下级）'
    const id = Number(key.replace(/^res:/, ''))
    const entry = saveStore.save?.staStyles?.find(x => x.id === id)
    return entry?.name || `样式#${id}`
}
function applyChain(next: string[]) {
    props.target.staStyleChain = next.length > 0 ? next : undefined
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
    for(const s of saveStore.save?.staStyles ?? []) {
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
// 存档中是否还有可用的自定义车站样式（含数据源托管条目——它们也合入 save.staStyles）；
// 一个都没有时三处宿主的本编辑器只显示引导文案（2026-11-13）
const hasAnyStyles = computed(() => (saveStore.save?.staStyles?.length ?? 0) > 0)

// ===== 单元类别作用域（缺省 = 全勾选；写回时换引用并剪空，见模块注释） =====
function scopeCheckedOf(key: string, scopeKey: keyof StaStyleScope): boolean {
    return props.target.staStyleChainScopes?.[key]?.[scopeKey] ?? true
}
function onScopeChange(key: string, scopeKey: keyof StaStyleScope, e: Event) {
    const checked = (e.target as HTMLInputElement).checked
    const scopes = { ...(props.target.staStyleChainScopes ?? {}) }
    const cur: StaStyleScope = { ...(scopes[key] ?? {}) }
    if(checked)
        delete cur[scopeKey]
    else
        cur[scopeKey] = false
    if(Object.keys(cur).length > 0)
        scopes[key] = cur
    else
        delete scopes[key]
    props.target.staStyleChainScopes = Object.keys(scopes).length > 0 ? scopes : undefined
    envStore.rerender()
}

// ===== 传染性三态（缺省 'off' 不落库；写回时换引用并剪空） =====
function spreadOf(key: string): StaStyleSpread {
    return props.target.staStyleChainSpread?.[key] ?? 'off'
}
function onSpreadChange(key: string, e: Event) {
    const v = (e.target as HTMLSelectElement).value as StaStyleSpread
    const spread = { ...(props.target.staStyleChainSpread ?? {}) }
    if(v === 'off')
        delete spread[key]
    else
        spread[key] = v
    props.target.staStyleChainSpread = Object.keys(spread).length > 0 ? spread : undefined
    envStore.rerender()
}
</script>

<template>
<div class="staChainEditor">
    <div v-if="!hasAnyStyles" class="chainEmpty">请先添加车站样式以在此处使用</div>
    <template v-else>
    <div class="chainList">
        <div v-for="(key, i) in chainKeys" :key="key" class="chainItem">
            <div class="chainItemMain">
                <span class="chainName">{{ chainNameOf(key) }}</span>
                <button v-if="i !== 0" class="lite" @click="moveChainItemUp(i)">上移</button>
                <button class="lite cancel" @click="removeFromChain(i)">移除</button>
            </div>
            <template v-if="key !== 'default'">
                <div class="chainScopes">
                    <label v-for="d in staScopeCheckboxDefs" :key="d.key" :title="d.title">
                        <input type="checkbox"
                            :checked="scopeCheckedOf(key, d.key)"
                            @change="onScopeChange(key, d.key, $event)" />
                        {{ d.label }}
                    </label>
                </div>
                <div class="chainSpread">
                    <span>传染</span>
                    <select :value="spreadOf(key)" @change="onSpreadChange(key, $event)">
                        <option v-for="o in staSpreadOptions" :key="o.value" :value="o.value" :title="o.title">
                            {{ o.label }}
                        </option>
                    </select>
                    <StaSpreadHelp />
                </div>
            </template>
        </div>
        <div v-if="chainKeys.length === 0" class="chainEmpty">未设置，顺延给下级</div>
    </div>
    <!-- 宿主可选注入（如线/组级的"样式参数"入口），位于添加 select 正上方 -->
    <slot name="beforeAdd" />
    <div class="chainAdd">
        <select v-model="chainAddPick" @change="onChainAdd">
            <option value="" disabled>+添加使用的车站样式</option>
            <option v-for="o in addableOptions" :key="o.key" :value="o.key">{{ o.name }}</option>
        </select>
    </div>
    </template>
</div>
</template>

<style scoped lang="scss">
.staChainEditor{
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
        .chainScopes{
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 2px 10px;
            label{
                display: flex;
                align-items: center;
                gap: 3px;
                font-size: 12px;
                color: #555;
                cursor: pointer;
                white-space: nowrap;
            }
        }
        .chainSpread{
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            color: #555;
            select{
                flex-grow: 1;
                min-width: 0;
            }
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
