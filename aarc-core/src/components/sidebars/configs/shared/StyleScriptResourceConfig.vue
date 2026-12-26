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
import { fetchDataSource, mergeDataSourceItems, findHostDataSource } from 'aarc-core/models/save/dataSourceOps';
import { hasUserFileUploader } from 'aarc-core/models/save/lineStyleResourceOps';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useUserFileFavoriteStore } from 'aarc-core/models/stores/utils/userFileFavoriteStore';
import { useResourceAccessStore } from 'aarc-core/models/stores/utils/resourceAccessStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { storeToRefs } from 'pinia';
import { ref, reactive, computed, watch, nextTick } from 'vue';
import ConfigSection from './ConfigSection.vue';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import StyleParamsForm from './StyleParamsForm.vue';
import StaSpreadHelp from './StaSpreadHelp.vue';
import {
    StyleScriptResource, StyleScriptResourceConfigSpec
} from './styleScriptResourceConfig';
import { StyleParamValue, StyleParamValues, resolveStyleParams } from 'aarc-core/models/cvs/recordCanvas/params';
import { staSpreadOptions } from 'aarc-core/models/cvs/staStyle/scope';
import { debounce } from 'aarc-core/utils/lang/debounce';

/**
 * 样式脚本资源（车站样式/文字标签样式）配置面板：两种资源的面板逻辑完全同构，
 * 差异（存档字段/链配置/store/头像/上传/文案）全部经 spec 注入，
 * 见 StaStylesConfig.vue / TagStylesConfig.vue 薄壳。
 */

const props = defineProps<{ spec: StyleScriptResourceConfigSpec }>()
const spec = props.spec

const saveStore = useSaveStore()
const { save } = storeToRefs(saveStore)
const envStore = useEnvStore()
const userFileFavoriteStore = useUserFileFavoriteStore()
const { uploadAccessNotice } = storeToRefs(useResourceAccessStore())
const { showPop } = useUniqueComponentsStore()

type StyleMeta = Pick<StyleScriptResource,
    'summary' | 'copyrightOwner' | 'license' | 'caveats' | 'description'>
const metaFieldLabels: [keyof StyleMeta, string][] = [
    ['summary', '简短描述'],
    ['copyrightOwner', '版权所有者'],
    ['license', '许可证'],
    ['caveats', '注意事项'],
]
function pickMeta(src: unknown): StyleMeta {
    const rec = src as Record<string, unknown>
    const meta: StyleMeta = {}
    for (const [k] of metaFieldLabels)
        if (typeof rec[k] === 'string' && (rec[k] as string).trim())
            meta[k] = rec[k] as string
    if (typeof rec.description === 'string' && rec.description.trim())
        meta.description = rec.description
    return meta
}
function metaRowsOf(s: StyleScriptResource) {
    return metaFieldLabels
        .filter(([k]) => s[k])
        .map(([k, label]) => ({ label, value: s[k] }))
}
/** 列表条目的完整描述折叠展开状态（初始不显示） */
const descExpanded = reactive<Record<number, boolean>>({})

const entries = computed(() => save.value ? spec.listEntries(save.value) : undefined)

// 样式是否被数据源托管：与某个开启"覆盖同名"的数据源同名（动态判断，随数据源增删改名即时生效）
function hostDsOf(s: StyleScriptResource) {
    return save.value ? findHostDataSource(save.value, spec.dataSourceType, s.name) : undefined
}
const editingEntry = computed(() =>
    entries.value?.find(x => x.id === editingId.value))
const editingHostDs = computed(() => editingEntry.value ? hostDsOf(editingEntry.value) : undefined)

// ===== 样式链：多个样式按优先级依次接管，不画的单元沿链下传，内置 default 兜底 =====
const chainKeys = computed(() => spec.chain.value)

function chainNameOf(key: string): string {
    if (key === 'default')
        return '默认样式'
    const id = Number(key.replace(/^res:/, ''))
    const entry = entries.value?.find(x => x.id === id)
    return entry?.name || `样式#${id}`
}
function addToChain(key: string) {
    if (!key)
        return
    spec.chain.value = [...spec.chain.value, key]
    envStore.rerender()
}
function removeFromChain(idx: number) {
    const arr = [...spec.chain.value]
    arr.splice(idx, 1)
    spec.chain.value = arr
    envStore.rerender()
}
function moveChainItemUp(idx: number) {
    if (idx <= 0)
        return
    const arr = [...spec.chain.value]
    const [x] = arr.splice(idx, 1)
    arr.splice(idx - 1, 0, x)
    spec.chain.value = arr
    envStore.rerender()
}
// 可选样式 = 未入链的已加载条目；'default' 不提供——它是解析截断符而非竞争样式
// （本级"其后忽略"，级联下点/线/组级更无法盖过下级），底部固定兜底行已展示
const addableOptions = computed(() => {
    const inChain = new Set(chainKeys.value)
    const opts: { key: string, name: string }[] = []
    for (const s of entries.value ?? []) {
        const key = spec.registryKeyOf(s.id)
        if (!inChain.has(key))
            opts.push({ key, name: s.name || '未命名' })
    }
    return opts
})
const chainAddPick = ref('')
function onChainAdd() {
    addToChain(chainAddPick.value)
    chainAddPick.value = ''
}

// ===== 链上样式的单元类别作用域（可选，仅车站样式 spec 注入）=====
function scopeCheckedOf(key: string, scopeKey: string): boolean {
    return spec.chainScopes?.get(key)?.[scopeKey] ?? true
}
function onScopeChange(key: string, scopeKey: string, e: Event) {
    spec.chainScopes?.set(key, scopeKey, (e.target as HTMLInputElement).checked)
    envStore.rerender()
}

// ===== 链上样式的传染性三态（可选，仅车站样式 spec 注入）=====
function onSpreadChange(key: string, e: Event) {
    spec.chainSpread?.set(key, (e.target as HTMLSelectElement).value as 'off' | 'cluster' | 'link')
    envStore.rerender()
}

// ===== 样式参数（diy-style-params）：链上样式的全局参数编辑弹窗 =====
// 按钮仅在样式已加载且声明了可全局设置的参数（scope !== 'unit'）时出现
const paramsEditKey = ref<string>()  // 正在编辑参数的链 key（undefined = 关闭）
const paramsEditDecls = computed(() =>
    (paramsEditKey.value ? spec.paramDeclsOf(paramsEditKey.value) : undefined)
        ?.filter(d => d.scope !== 'unit'))
/** 声明默认值（本层未设置时的显示值） */
const paramsEditFallbacks = computed<StyleParamValues>(() =>
    resolveStyleParams(paramsEditDecls.value, undefined, undefined))
const paramsEditValues = computed(() =>
    paramsEditKey.value ? spec.paramsOf(paramsEditKey.value) : undefined)
/** 参数改值重绘：滑块拖动事件密集，防抖（同 CarpetConfig 模式） */
const rerenderParamsDebounced = debounce(() => envStore.rerender([], []), 500)
function setChainParam(name: string, v: StyleParamValue) {
    const key = paramsEditKey.value
    if (!key) return
    spec.setParams(key, { ...spec.paramsOf(key), [name]: v })
    rerenderParamsDebounced()
}
function unsetChainParam(name: string) {
    const key = paramsEditKey.value
    if (!key) return
    const cur = { ...spec.paramsOf(key) }
    delete cur[name]
    spec.setParams(key, Object.keys(cur).length > 0 ? cur : undefined)
    rerenderParamsDebounced()
}
function resetChainParams() {
    const key = paramsEditKey.value
    if (!key) return
    spec.setParams(key, undefined)
    rerenderParamsDebounced()
}
/** 链上 key 是否有可全局设置的参数（决定"参数"按钮显隐） */
function hasGlobalParams(key: string): boolean {
    return !!spec.paramDeclsOf(key)?.some(d => d.scope !== 'unit')
}

// ===== 新建/编辑（共用弹窗）：以粘贴 JSON 条目为编辑方式（{ "name"?, "code", ...元数据 }） =====
const editModalShow = ref(false)
const editingId = ref<number>()  // undefined 表示新建
const pasteText = ref('')  // 粘贴区：无论新建/编辑，打开时始终为空
const draftName = ref('')
const draftCode = ref('')
const draftMeta = ref<StyleMeta>({})
const pasteError = ref('')

/** 粘贴区清空时回到条目现状；粘贴后改为显示 JSON 中的元数据 */
function loadDraftFromEntry() {
    pasteError.value = ''
    const entry = editingId.value === undefined ? undefined
        : entries.value?.find(x => x.id === editingId.value)
    draftName.value = entry?.name ?? ''
    draftCode.value = entry?.code ?? ''
    draftMeta.value = entry ? pickMeta(entry) : {}
}
function tryApplyPaste() {
    const text = pasteText.value.trim()
    if (!text) {
        loadDraftFromEntry()
        return
    }
    let parsed: unknown
    try {
        parsed = JSON.parse(text)
    } catch (e) {
        pasteError.value = `JSON 解析失败：${e instanceof Error ? e.message : String(e)}`
        return
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        pasteError.value = 'JSON 解析失败：顶层应为样式条目对象（{ "name"?, "code", ... }）'
        return
    }
    const p = parsed as Record<string, unknown>
    if (typeof p.code !== 'string' || !p.code.trim()) {
        pasteError.value = 'JSON 解析失败：缺少 code 字段（样式脚本本体）'
        return
    }
    pasteError.value = ''
    draftName.value = typeof p.name === 'string' ? p.name : ''
    draftCode.value = p.code
    draftMeta.value = pickMeta(p)
}
watch(pasteText, tryApplyPaste)

// ===== 编辑弹窗内的资源头像预览（固定样例场景渲染，与上传缩略图同路径） =====
const avatarCanvas = ref<HTMLCanvasElement>()
const avatarState = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
const avatarError = ref('')
let avatarRunToken = 0
async function renderDraftAvatar() {
    const canvas = avatarCanvas.value
    if (!canvas) return
    const token = ++avatarRunToken
    if (!draftCode.value.trim()) {
        avatarState.value = 'idle'
        avatarError.value = ''
        return
    }
    avatarState.value = 'loading'
    avatarError.value = ''
    try {
        await spec.drawAvatar(draftCode.value, canvas)
        if (token !== avatarRunToken) return
        avatarState.value = 'ok'
    } catch (e) {
        if (token !== avatarRunToken) return
        avatarState.value = 'error'
        avatarError.value = e instanceof Error ? e.message : String(e)
    }
}
watch(draftCode, () => {
    if (editModalShow.value)
        void renderDraftAvatar()
})

const draftMetaRows = computed(() =>
    metaFieldLabels
        .filter(([k]) => draftMeta.value[k])
        .map(([k, label]) => ({ label, value: draftMeta.value[k] })))

function openCreate() {
    editingId.value = undefined
    pasteText.value = ''
    loadDraftFromEntry()
    editModalShow.value = true
    nextTick(() => void renderDraftAvatar())
}
function openEdit(entry: StyleScriptResource) {
    editingId.value = entry.id
    pasteText.value = ''
    loadDraftFromEntry()
    editModalShow.value = true
    nextTick(() => void renderDraftAvatar())
}
async function applyEdit() {
    if (!save.value) return
    if (pasteText.value.trim() && pasteError.value) {
        showPop('粘贴内容的 JSON 解析失败，请修正后再确定', 'failed')
        return
    }
    const newName = draftName.value.trim() || undefined
    if (editingId.value === undefined) {
        if (!draftCode.value.trim()) {
            showPop('请先粘贴样式 JSON', 'failed')
            return
        }
        spec.ensureEntries(save.value).push({
            id: saveStore.getNewId(),
            name: newName,
            code: draftCode.value,
            ...draftMeta.value
        })
        if (findHostDataSource(save.value, spec.dataSourceType, newName))
            showPop('请注意同名数据源\n加载会覆盖', 'warning')
    } else {
        const entry = entries.value?.find(x => x.id === editingId.value)
        if (!entry) return
        const before = findHostDataSource(save.value, spec.dataSourceType, entry.name)
        entry.name = newName
        entry.code = draftCode.value
        entry.summary = draftMeta.value.summary
        entry.copyrightOwner = draftMeta.value.copyrightOwner
        entry.license = draftMeta.value.license
        entry.caveats = draftMeta.value.caveats
        entry.description = draftMeta.value.description
        const after = findHostDataSource(save.value, spec.dataSourceType, entry.name)
        if (before && !after)
            showPop('不再有同名数据源\n不再会被覆盖', 'info')
        else if (!before && after)
            showPop('请注意同名数据源\n加载会覆盖', 'warning')
    }
    editModalShow.value = false
    await spec.store.ensureAllLoaded()
    envStore.rerender()
}

// ===== 上传为资源（编辑弹窗内）：上传当前草稿（粘贴后即为 JSON 中的新内容）。
// 同名覆盖警告由宿主上传守卫按需弹出（web 的 OverwriteConfirmPrompt，挂载于 App.vue，
// 声明在组件树最末 → body 中位于本弹窗之后，同 z-index 时覆盖确认显示在上层）。 =====
const uploading = ref(false)
async function uploadDraft() {
    if (uploading.value) return
    if (pasteText.value.trim() && pasteError.value) {
        showPop('粘贴内容的 JSON 解析失败，无法上传', 'failed')
        return
    }
    if (!draftCode.value.trim()) {
        showPop('请先粘贴样式 JSON', 'failed')
        return
    }
    uploading.value = true
    try {
        const res = await spec.upload({
            name: draftName.value || undefined,
            code: draftCode.value,
            ...draftMeta.value
        })
        if (res === 'ok')
            showPop('上传成功，可前往"文件"页收藏', 'success')
        else if (res === 'failed')
            showPop('上传失败', 'failed')
        // canceled（覆盖确认等环节主动取消）不打扰
    } catch (e) {
        // 预览渲染失败 = 脚本不可用
        showPop(`样式脚本不可用：${e instanceof Error ? e.message : e}`, 'failed')
    } finally {
        uploading.value = false
    }
}

// ===== 删除（弹窗确认） =====
const deleteTarget = ref<StyleScriptResource>()
function confirmDelete() {
    const entry = deleteTarget.value
    deleteTarget.value = undefined
    if (!entry) return
    const idx = entries.value?.findIndex(x => x.id === entry.id)
    if (idx === undefined || idx < 0) return
    entries.value?.splice(idx, 1)
    // 删除正被选用的样式时从链中移除
    const key = spec.registryKeyOf(entry.id)
    spec.chain.value = spec.chain.value.filter(k => k !== key)
    spec.store.ensureAllLoaded().then(() => envStore.rerender())
}

// ===== 从收藏添加 =====
async function pickFromFavorites() {
    userFileFavoriteStore.openFavoritesSidebar({
        fileType: spec.fileType,
        closeOnSelect: true,
        onSelected: async (_f, contentUrl) => {
            if (!contentUrl) {
                showPop('该资源缺少固定链接，无法取用', 'failed')
                return
            }
            if (!save.value) return
            const result = await fetchDataSource(contentUrl, { isStyleScript: true })
            if (!result.ok || result.data === undefined) {
                showPop(result.errmsg || '加载失败', 'failed')
                return
            }
            // 合并按 overwriteSameName 进行：先列出将被覆盖的同名项，请用户确认
            const existingNames = new Set(
                entries.value?.map(x => x.name).filter((n): n is string => !!n))
            const overwriting = Array.isArray(result.data)
                ? [...new Set(result.data
                    .map(it => (it && typeof it === 'object')
                        ? (it as { name?: unknown }).name : undefined)
                    .filter((n): n is string => typeof n === 'string' && existingNames.has(n)))]
                : []
            if (overwriting.length > 0
                && !window.confirm(`会覆盖已有的同名${spec.kindLabel}：${overwriting.join('、')}\n确定继续吗？`))
                return
            const report = mergeDataSourceItems(save.value, saveStore.getNewId,
                { id: 0, url: contentUrl, type: spec.dataSourceType, overwriteSameName: true }, result.data)
            if (report.errors.length > 0) {
                showPop(report.errors.join('，'), 'failed')
                return
            }
            await spec.store.ensureAllLoaded()
            envStore.rerender()
            showPop(`已添加 ${report.added + report.overwritten} 个${spec.kindLabel}`, 'success')
        }
    })
}

</script>

<template>
<ConfigSection :title="spec.kindLabel">
<!-- 访问屏蔽（浏览模式非所有者）：整段内容替换为原因文案（同 数据源/文本标签图标 栏目） -->
<div v-if="uploadAccessNotice">{{ uploadAccessNotice }}</div>
<div v-else class="styleRes">
    <div class="smallNote preLine" style="text-align: center;">{{ spec.introNote }}</div>
    <div class="styleChain">
        <b>样式链（实际使用）</b>
        <div class="smallNote" style="text-align: center;">此处的样式链适用于整个存档</div>
        <div class="chainList">
            <div v-for="(key, i) in chainKeys" :key="key" class="chainItem">
                <div class="chainItemMain">
                    <span class="chainName">{{ chainNameOf(key) }}</span>
                    <button v-if="hasGlobalParams(key)" class="lite" @click="paramsEditKey = key">参数</button>
                    <button v-if="i !== 0" class="lite" @click="moveChainItemUp(i)">上移</button>
                    <button class="lite cancel" @click="removeFromChain(i)">移除</button>
                </div>
                <div v-if="spec.chainScopes" class="chainScopes">
                    <label v-for="d in spec.chainScopes.defs" :key="d.key" :title="d.title">
                        <input type="checkbox"
                            :checked="scopeCheckedOf(key, d.key)"
                            @change="onScopeChange(key, d.key, $event)" />
                        {{ d.label }}
                    </label>
                </div>
                <div v-if="spec.chainSpread && key !== 'default'" class="chainSpread">
                    <span>传染</span>
                    <select :value="spec.chainSpread.get(key)" @change="onSpreadChange(key, $event)">
                        <option v-for="o in staSpreadOptions" :key="o.value" :value="o.value" :title="o.title">
                            {{ o.label }}
                        </option>
                    </select>
                    <StaSpreadHelp />
                </div>
            </div>
            <div class="chainItem chainFallback">
                <span class="chainName">内置默认样式</span>
                <span class="chainNote">（兜底）</span>
            </div>
        </div>
        <div class="chainAdd">
            <select v-model="chainAddPick" @change="onChainAdd">
                <option value="" disabled>+添加使用的样式</option>
                <option v-for="o in addableOptions" :key="o.key" :value="o.key">{{ o.name }}</option>
            </select>
        </div>
        <div class="smallNote">样式的显示问题由其作者负责，遇到问题请联系其作者</div>
        <div class="smallNote preLine">{{ spec.chainNote }}</div>
    </div>
    <b class="repoTitle">样式库（可供使用）</b>
    <div v-for="s in entries" :key="s.id" class="styleResItem">
        <div class="styleResHead">
            <span class="styleResName">{{ s.name || '未命名' }}</span>
            <span class="styleResStatus" :class="spec.store.getStatusOf(s.id)?.state">
                {{ spec.store.getStatusOf(s.id)?.state === 'ready' ? '已加载'
                    : spec.store.getStatusOf(s.id)?.state === 'errored' ? '出错'
                    : '加载中' }}
            </span>
        </div>
        <div v-if="spec.store.getStatusOf(s.id)?.state === 'errored'" class="styleResError">
            {{ spec.store.getStatusOf(s.id)?.errorMessage }}
        </div>
        <div v-if="metaRowsOf(s).length" class="styleResMeta">
            <div v-for="row in metaRowsOf(s)" :key="row.label" class="styleResMetaRow">
                <span class="styleResMetaLabel">{{ row.label }}</span>
                <span class="styleResMetaValue">{{ row.value }}</span>
            </div>
        </div>
        <div v-if="s.description" class="styleResDescWrap">
            <button class="lite" @click="descExpanded[s.id] = !descExpanded[s.id]">
                {{ descExpanded[s.id] ? '收起完整描述' : '展开完整描述' }}
            </button>
            <div v-if="descExpanded[s.id]" class="styleResDesc">{{ s.description }}</div>
        </div>
        <div class="styleResOps">
            <button class="lite" @click="openEdit(s)">编辑</button>
            <button class="lite cancel" @click="deleteTarget = s">删除</button>
        </div>
    </div>
    <div class="styleResAdd">
        <button v-if="userFileFavoriteStore.hasOpenFavoritesSidebar" @click="pickFromFavorites">从收藏添加</button>
        <button class="ok" @click="openCreate">+新建样式</button>
    </div>

    <Prompt v-if="editModalShow" :bg-click-close="false" @close="editModalShow = false">
        <div class="styleResModal">
            <div class="styleResModalTitle">{{ editingId === undefined ? '新建' : '编辑' }}{{ spec.kindLabel }}</div>
            <div v-if="editingHostDs" class="styleResDsHint">
                该样式由数据源「{{ editingHostDs.name }}」托管，修改会在下次加载/自动更新时被覆盖
            </div>
            <textarea
                v-model="pasteText"
                class="styleResPaste"
                placeholder="请把样式粘贴在此"
                spellcheck="false"></textarea>
            <div v-if="pasteError" class="styleResPasteError">{{ pasteError }}</div>
            <div v-else-if="draftName || draftCode || draftMetaRows.length || draftMeta.description" class="styleResInfo">
                <div class="styleResMetaRow">
                    <span class="styleResMetaLabel">名称</span>
                    <span class="styleResMetaValue">{{ draftName || '未命名' }}</span>
                </div>
                <div v-for="row in draftMetaRows" :key="row.label" class="styleResMetaRow">
                    <span class="styleResMetaLabel">{{ row.label }}</span>
                    <span class="styleResMetaValue">{{ row.value }}</span>
                </div>
                <div v-if="draftMeta.description" class="styleResMetaRow">
                    <span class="styleResMetaLabel">完整描述</span>
                    <span class="styleResMetaValue">{{ draftMeta.description }}</span>
                </div>
            </div>
            <div v-else class="smallNote" style="text-align: center;">粘贴样式 JSON 后在此显示名称与元数据</div>
            <div class="styleResAvatar">
                <canvas ref="avatarCanvas" :width="spec.avatarSize" :height="spec.avatarSize"></canvas>
                <div class="styleResAvatarSide">
                    <div class="smallNote">{{ spec.avatarNote }}</div>
                    <div class="smallNote">仅在粘贴了json时显示“上传为资源”按钮</div>
                    <div v-if="avatarState === 'loading'" class="smallNote">渲染中…</div>
                    <div v-else-if="avatarState === 'error'" class="styleResAvatarError">{{ avatarError }}</div>
                    <button class="lite" :disabled="avatarState === 'loading' || !draftCode.trim()"
                        @click="renderDraftAvatar">重新渲染</button>
                </div>
            </div>
            <div class="styleResOps">
                <button class="minor" @click="editModalShow = false">取消</button>
                <!-- 仅在刚粘贴了新 JSON 且预览渲染成功时才允许上传：
                    未粘贴时只能"添加到本存档"，避免把从收藏等处获得的他人样式原样据为己地上传 -->
                <button
                    v-if="hasUserFileUploader() && !!pasteText.trim() && !pasteError && avatarState === 'ok'"
                    class="confirm"
                    :disabled="uploading"
                    @click="uploadDraft">
                    {{ uploading ? '上传中...' : '上传为资源' }}
                </button>
                <button class="ok" @click="applyEdit">添加到本存档</button>
            </div>
        </div>
    </Prompt>

    <Prompt v-if="paramsEditKey" :bg-click-close="true" @close="paramsEditKey = undefined">
        <div class="styleResModal styleParamsModal">
            <div class="styleResModalTitle">{{ chainNameOf(paramsEditKey) }} · 参数（对本存档全局生效）</div>
            <StyleParamsForm
                :decls="paramsEditDecls ?? []"
                :values="paramsEditValues"
                :fallbacks="paramsEditFallbacks"
                fallback-label="默认"
                :cluster-badges="spec.clusterBadges"
                @set="setChainParam"
                @unset="unsetChainParam" />
            <div class="styleResOps">
                <button class="lite" @click="resetChainParams">全部恢复默认</button>
                <button class="ok" @click="paramsEditKey = undefined">完成</button>
            </div>
        </div>
    </Prompt>

    <Prompt v-if="deleteTarget" :bg-click-close="false" @close="deleteTarget = undefined">
        <div class="styleResModal styleResDeleteModal">
            <div>确认删除{{ spec.kindLabel }}「{{ deleteTarget.name || '未命名' }}」？</div>
            <div v-if="hostDsOf(deleteTarget)" class="styleResDsHint">
                该样式由数据源「{{ hostDsOf(deleteTarget)?.name }}」加载而来，删除后下次加载/自动更新会重新引入
            </div>
            <div class="styleResOps">
                <button class="cancel" @click="deleteTarget = undefined">取消</button>
                <button class="ok" @click="confirmDelete">确定</button>
            </div>
        </div>
    </Prompt>
</div>
</ConfigSection>
</template>

<style scoped lang="scss">
.preLine{
    white-space: pre-line;
}
.styleRes{
    padding: 5px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.styleChain{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    > b{
        font-size: 13px;
        color: #666;
    }
    .chainList{
        width: 100%;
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
        &.chainFallback{
            flex-direction: row;
            align-items: center;
            justify-content: center;
            gap: 6px;
            background-color: #f6f6f6;
            border: 1px dashed #bbb;
            .chainNote{
                font-size: 12px;
                color: #888;
            }
        }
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

b.repoTitle{
    font-size: 13px;
    color: #666;
    display: block;
    text-align: center;
}

.styleResItem{
    border-radius: 10px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    box-shadow: 0px 0px 5px 0px #ccc;
    background-color: #eee;
    .styleResHead{
        display: flex;
        justify-content: space-between;
        align-items: center;
        .styleResName{
            font-weight: bold;
            font-size: 14px;
        }
        .styleResStatus{
            font-size: 12px;
            color: #666;
            &.ready{ color: #2a7; }
            &.errored{ color: #c22; }
        }
    }
    .styleResError{
        font-size: 12px;
        color: #c22;
        background: #ffebee;
        padding: 4px 6px;
        border-radius: 4px;
        word-break: break-all;
    }
    .styleResMeta{
        display: flex;
        flex-direction: column;
        gap: 2px;
    }
    .styleResDescWrap{
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
    }
    .styleResDesc{
        font-size: 12px;
        color: #444;
        background: #f6f6f6;
        border: 1px dashed #bbb;
        border-radius: 4px;
        padding: 4px 6px;
        white-space: pre-wrap;
        word-break: break-all;
    }
}
.styleResMetaRow{
    display: flex;
    gap: 6px;
    font-size: 12px;
    align-items: baseline;
    .styleResMetaLabel{
        color: #888;
        flex-shrink: 0;
    }
    .styleResMetaValue{
        color: #333;
        word-break: break-all;
        white-space: pre-wrap;
    }
}
.styleResOps{
    display: flex;
    justify-content: center;
    gap: 6px;
}
.styleResAdd{
    display: flex;
    justify-content: center;
    gap: 6px;
}
.styleResModal{
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 70vw;
    max-width: 560px;
    .styleResModalTitle{
        font-weight: bold;
        font-size: 14px;
        text-align: center;
    }
    .styleResPaste{
        height: 72px;
        width: unset;
        font-family: monospace;
        font-size: 12px;
        white-space: pre;
    }
    .styleResPasteError{
        font-size: 12px;
        color: #c22;
        background: #ffebee;
        padding: 4px 6px;
        border-radius: 4px;
        word-break: break-all;
    }
    .styleResInfo{
        display: flex;
        flex-direction: column;
        gap: 2px;
        max-height: 160px;
        overflow-y: auto;
    }
    .styleResAvatar{
        display: flex;
        align-items: flex-start;
        gap: 10px;
        canvas{
            width: 128px;
            height: 128px;
            border: 1px solid #ddd;
            border-radius: 4px;
            flex-shrink: 0;
        }
        .styleResAvatarSide{
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
        }
        .styleResAvatarError{
            font-size: 12px;
            color: #c22;
            word-break: break-all;
        }
    }
}
.styleResDeleteModal{
    width: auto;
    min-width: 260px;
    max-width: 420px;
    text-align: center;
}
.styleParamsModal{
    width: 70vw;
    max-width: 420px;
}
.styleResDsHint{
    font-size: 12px;
    color: #c22;
    word-break: break-all;
}
</style>
