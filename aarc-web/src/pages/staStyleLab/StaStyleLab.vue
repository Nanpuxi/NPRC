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
import { computed, nextTick, onBeforeMount, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents'
import {
    createSandboxedStaStyle, fetchStaStyleParamDecls, recordStaStyleSamples, SandboxedStaStyle, StaStyleSampleRecordings
} from 'aarc-core/models/cvs/staStyle/sandboxHost'
import StyleParamsForm from 'aarc-core/components/sidebars/configs/shared/StyleParamsForm.vue'
import {
    resolveStyleParams, StyleParamDecl, StyleParamValue, StyleParamValues
} from 'aarc-core/models/cvs/recordCanvas/params'
import { drawStaStyleAvatar, staStyleAvatarSize } from 'aarc-core/models/cvs/staStyle/avatar'
import { unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { replayStaInstructions } from 'aarc-core/models/cvs/staStyle/adapters'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { StaInstruction } from 'aarc-core/models/cvs/staStyle/types'
import {
    staStyleSamplePointScenarios, staStyleSampleClusterScenarios, staStyleSampleLinkScenarios,
    staStyleSampleFrames, resolveStaStyleSamplePaint, staStyleSamplePalette
} from 'aarc-core/models/cvs/staStyle/samples'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useResetterStore } from 'aarc-core/models/stores/utils/resetterStore'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs'

/**
 * 车站样式画廊页（dev-only，docs/diy-sta-style/ai-authoring.md 3.2）：
 * 页面一次只展示一个样式，由下拉框（persist 到 localStorage）选择，三种模式——
 * - 资源头像：上传资源时使用的正方形缩略图，固定内置预览存档整帧渲染
 *   （staStyle/avatar.ts；与编辑弹窗预览/上传缩略图/lab @avatar.png 同一场景）。
 * - 原子样例：选中样式 × 共享样例库全场景网格（recordStaStyleSamples
 *   一次性录制；defer/单单元抛错已按宿主语义替换为 default 录制，所见=编辑器实际）。
 * - 实战存档：以真实存档整帧渲染（renderMainCvs 同路径，含线路/地形/站名），
 *   样式经 createSandboxedStaStyle 常驻会话驱动：会话活到切换条目/离开页面
 *   （不在首帧后销毁），录制迟到/重录由 onUpdate 补画；渲染等待只认"本帧是否
 *   有在途录制"（hasPendingRecordings），无固定超时的硬门槛。
 *   存档来源：staStyleLab/preview.save.json（未放置时实战模式不显示，持久化选择也回退原子样例）；
 *   修改样式文件或 preview.save.json 后整页自动刷新（vite.config.ts 的 fullReload）。
 * 实战模式会临时占用全局 saveStore/configStore（dev-only 页，离开时还原样式链与画布块）；
 * 资源头像模式在临时 pinia 中收集场景，不占用全局 store。
 * 参数面板：样式声明了 params 时显示在左侧栏（StyleParamsForm 复用编辑器共享表单，
 * 显示声明默认值）；调整值按样式文件持久化到 localStorage（仅本页预览用，不落存档），
 * 改动经防抖后按当前模式重渲染——头像/原子样例以 paramsOverride 直通一次性录制，
 * 实战模式写入 config.staStyleParams（全局层）与每个控制点的 staStyleParams
 * （单元层），走编辑器同一决议/失效路径。
 */

interface GalleryCell {
    title: string
    /** 逻辑中心（cell 居中用） */
    center: [number, number]
    /** 按绘制顺序排列的录制（团的四槽/链接的三槽/点的单份） */
    recs: StaInstruction[][]
}

interface StyleEntry {
    name: string
    file: string
    description?: string
    state: 'loading' | 'ok' | 'error'
    error?: string
    cells: GalleryCell[]
    realState: 'idle' | 'loading' | 'ok' | 'error'
    realError?: string
    avatarState: 'idle' | 'loading' | 'ok' | 'error'
    avatarError?: string
}

// 每样式一个完整 JSON 条目 { name?, code, description?, ...元数据 }（与 StaStyleResource 同构）
const styleJsons = import.meta.glob('../../../../staStyleLab/styles/*.json',
    { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const previewSaveRaws = import.meta.glob('../../../../staStyleLab/preview.save.json',
    { query: '?raw', import: 'default', eager: true }) as Record<string, string>
/** 未放置 staStyleLab/preview.save.json 时禁用实战模式（隐藏按钮，持久化的 real 也回退 atomic） */
const hasPreviewSave = Object.keys(previewSaveRaws).length > 0

function fileOf(globKey: string): string {
    return globKey.slice(globKey.lastIndexOf('/') + 1)
}
function codeOf(file: string): string | undefined {
    return codeByFile.get(file)
}
const codeByFile = new Map<string, string>()
const entries = reactive<StyleEntry[]>(Object.entries(styleJsons).map(([k, raw]) => {
    const file = fileOf(k)
    const parsed = JSON.parse(raw) as { name?: string, code?: string, description?: string }
    if (typeof parsed.code === 'string')
        codeByFile.set(file, parsed.code)
    return {
        name: parsed.name || file.replace(/\.json$/, ''), file, description: parsed.description,
        state: 'loading', cells: [], realState: 'idle', avatarState: 'idle'
    }
}))

// ===== 页面选项（持久化） =====

const lsKeyMode = 'staStyleLab:mode'
const lsKeyStyle = 'staStyleLab:style'
type LabMode = 'avatar' | 'atomic' | 'real'

const storedMode = localStorage.getItem(lsKeyMode)
const mode = ref<LabMode>(
    storedMode === 'avatar' || storedMode === 'atomic' ? storedMode
        : storedMode === 'real' && hasPreviewSave ? 'real' : 'avatar')
const initialStyleFile = (() => {
    const saved = localStorage.getItem(lsKeyStyle)
    if (saved && entries.some(e => e.file === saved))
        return saved
    return entries[0]?.file ?? ''
})()
const activeFile = ref(initialStyleFile)
/** 持久化的样式可能已被删除：兜底回第一个 */
const activeEntry = computed<StyleEntry | undefined>(
    () => entries.find(e => e.file === activeFile.value) ?? entries[0])

function selectStyle(file: string) {
    if (activeFile.value === file)
        return
    activeFile.value = file
    localStorage.setItem(lsKeyStyle, file)
    if (mode.value === 'avatar') {
        void runAvatar()
    } else if (mode.value === 'atomic') {
        const e = activeEntry.value
        if (e && e.state !== 'ok')
            void runEntry(e)
    } else {
        void runReal()
    }
}

// ===== 参数面板（样式 params 预览） =====

const lsKeyParams = 'staStyleLab:params'
/** 每样式文件的调整值（仅本页预览用，不落存档；按文件持久化，刷新/热重载后保留） */
const paramsByFile = reactive<Record<string, StyleParamValues>>((() => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(lsKeyParams) ?? '{}')
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, StyleParamValues> : {}
    } catch {
        return {}
    }
})())
function persistParams() {
    localStorage.setItem(lsKeyParams, JSON.stringify(paramsByFile))
}

/** 参数声明按文件缓存（fetchStaStyleParamDecls 经真实握手 + 同一校验器） */
const declsByFile = reactive<Record<string, StyleParamDecl[]>>({})
const declsLoading = ref(false)
const activeDecls = computed<StyleParamDecl[]>(() => declsByFile[activeFile.value] ?? [])
const activeParams = computed<StyleParamValues | undefined>(() => paramsByFile[activeFile.value])
/** 声明默认值（未设置行的显示值与 fallbacks） */
const paramDefaults = computed(() => resolveStyleParams(activeDecls.value, undefined, undefined))

let declsToken = 0
async function ensureDecls(file: string) {
    if (declsByFile[file] || !codeOf(file))
        return
    const token = ++declsToken
    declsLoading.value = true
    try {
        const decls = await fetchStaStyleParamDecls(codeOf(file)!)
        if (token !== declsToken)
            return
        declsByFile[file] = decls
    } catch (err) {
        //失败不缓存：保持未缓存状态，切走再切回/整页刷新后自然重试
        console.warn(`[staStyleLab] 参数声明获取失败（${file}）：`, err)
    } finally {
        if (token === declsToken)
            declsLoading.value = false
    }
}
watch(activeFile, file => { void ensureDecls(file) })

function onParamSet(name: string, value: StyleParamValue) {
    const file = activeFile.value
    if (!paramsByFile[file])
        paramsByFile[file] = {}
    paramsByFile[file][name] = value
    persistParams()
    scheduleParamRerender()
}
function onParamUnset(name: string) {
    const file = activeFile.value
    if (!paramsByFile[file])
        return
    delete paramsByFile[file][name]
    persistParams()
    scheduleParamRerender()
}

/** 参数改动 → 防抖重渲染当前模式（滑杆拖动避免每 tick 重建沙箱会话） */
let paramRerenderTimer: ReturnType<typeof setTimeout> | undefined
function scheduleParamRerender() {
    if (paramRerenderTimer)
        clearTimeout(paramRerenderTimer)
    paramRerenderTimer = setTimeout(() => {
        paramRerenderTimer = undefined
        if (mode.value === 'avatar')
            void runAvatar()
        else if (mode.value === 'atomic') {
            const e = activeEntry.value
            if (e)
                void runEntry(e)
        } else {
            void runReal()
        }
    }, 250)
}

// ===== 资源头像模式 =====

const avatarCanvases = new Map<string, HTMLCanvasElement>()
function bindAvatarCanvas(el: unknown, e: StyleEntry) {
    const canvas = el as HTMLCanvasElement | null
    if (canvas)
        avatarCanvases.set(e.file, canvas)
    else
        avatarCanvases.delete(e.file)
}

let avatarRunToken = 0
async function runAvatar() {
    const token = ++avatarRunToken
    const e = activeEntry.value
    if (!e)
        return
    //等画布 ref 绑定
    await nextTick()
    e.avatarState = 'loading'
    e.avatarError = undefined
    try {
        const code = codeOf(e.file)
        if (!code)
            throw new Error(`样式文件缺失：styles/${e.file}`)
        const canvas = avatarCanvases.get(e.file)
        if (!canvas)
            throw new Error('画布未就绪')
        await drawStaStyleAvatar(code, canvas, undefined, paramsByFile[e.file])
        if (token !== avatarRunToken)
            return
        e.avatarState = 'ok'
    } catch (err) {
        if (token !== avatarRunToken)
            return
        e.avatarState = 'error'
        e.avatarError = err instanceof Error ? err.message : String(err)
    }
}

// ===== 原子样例模式 =====

const ptInfos = staStyleSamplePointScenarios.map(s => s.info)
const clInfos = staStyleSampleClusterScenarios.map(s => s.info)
const lkInfos = staStyleSampleLinkScenarios.map(s => s.info)

function buildCells(normal: StaStyleSampleRecordings, transparent: StaStyleSampleRecordings): GalleryCell[] {
    const cells: GalleryCell[] = []
    normal.points.forEach((intrs, i) => {
        const s = staStyleSamplePointScenarios[i]
        cells.push({ title: `pt:${s.name}`, center: s.info.pos, recs: [intrs] })
    })
    const clusterCells = (rec: StaStyleSampleRecordings, tag: string) =>
        rec.clusters.forEach((slots, i) => {
            const s = staStyleSampleClusterScenarios[i]
            const center: [number, number] = [
                (s.info.bbox[0] + s.info.bbox[2]) / 2, (s.info.bbox[1] + s.info.bbox[3]) / 2]
            cells.push({ title: `cl:${s.name}@${tag}`, center,
                recs: [slots.carpet, slots.body, slots.core, slots.linkMark, slots.top] })
        })
    clusterCells(normal, 'normal')
    clusterCells(transparent, 'transparent')
    normal.links.forEach((slots, i) => {
        const s = staStyleSampleLinkScenarios[i]
        const center: [number, number] = [
            (s.info.pts[0][0] + s.info.pts[1][0]) / 2, (s.info.pts[0][1] + s.info.pts[1][1]) / 2]
        cells.push({ title: `lk:${s.name}`, center, recs: [slots.carpet, slots.body, slots.core] })
    })
    return cells
}

async function runEntry(e: StyleEntry) {
    e.state = 'loading'
    e.error = undefined
    e.cells = []
    try {
        const code = codeOf(e.file)
        if (!code)
            throw new Error(`样式文件缺失：styles/${e.file}`)
        const paramsOverride = paramsByFile[e.file]
        const normal = await recordStaStyleSamples(
            code, ptInfos, clInfos, staStyleSampleFrames.normal, undefined, lkInfos, paramsOverride)
        //透明模式只需团级录制（点/链接不随 transparentMode 变化）
        const transparent = await recordStaStyleSamples(
            code, [], clInfos, staStyleSampleFrames.transparent, undefined, undefined, paramsOverride)
        e.cells = buildCells(normal, transparent)
        e.state = 'ok'
    } catch (err) {
        e.state = 'error'
        e.error = err instanceof Error ? err.message : String(err)
    }
}

const cellSize = 160
const scale = 3
function drawCell(el: unknown, cell: GalleryCell) {
    const canvas = el as HTMLCanvasElement | null
    const ctx = canvas?.getContext('2d')
    if (!ctx)
        return
    ctx.fillStyle = staStyleSamplePalette.bg
    ctx.fillRect(0, 0, cellSize, cellSize)
    const cvs = new CvsContext(new CvsBlock(scale,
        cell.center[0] * scale - cellSize / 2,
        cell.center[1] * scale - cellSize / 2, ctx))
    for (const rec of cell.recs)
        replayStaInstructions(rec, cvs, resolveStaStyleSamplePaint)
}

// ===== 实战存档模式 =====

const realCanvasW = ref(300)
const realCanvasH = ref(150)
/** 整帧画布边长上限（超出等比缩小，避免超大存档爆内存） */
const realCanvasLimit = 2048

const realCanvases = new Map<string, HTMLCanvasElement>()
function bindRealCanvas(el: unknown, e: StyleEntry) {
    const canvas = el as HTMLCanvasElement | null
    if (canvas)
        realCanvases.set(e.file, canvas)
    else
        realCanvases.delete(e.file)
}

let realRunToken = 0
/** 实战模式常驻的沙箱样式（同时只驻当前选中条目这一个）：录制可能迟到/重录
 *  （imgCache 补图、存档热重载后的重录），样式须活到 onUpdate 那一刻，故不在
 *  首帧后 dispose——只在切换条目或页面卸载时销毁（修复"首帧后销毁+固定超时
 *  把慢当完成"导致刷新后静默回落内置样式的问题） */
let activeRealStyle: SandboxedStaStyle | undefined
let activeRealKey = ''
let realEnvReady = false
let chainBackup: string[] = []
let visitorBackup = false

/** 装载实战存档并布置渲染环境（每次实战运行重载存档，清除上一轮的渲染副作用） */
function setupRealEnv(): { scale: number } {
    //实战模式仅在 preview.save.json 存在时可用（hasPreviewSave 已拦截入口）
    const raw = Object.values(previewSaveRaws)[0] as string
    const data: unknown = JSON.parse(raw)
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = normalizeSave(data)
    useResetterStore().resetDerivedStores()
    saveStore.ensureLinesOrdered()
    cs.readConfigFromSave()
    if (!realEnvReady) {
        chainBackup = [...(cs.config.staStyleChain ?? [])]
        const dispatcher = useMainCvsDispatcher()
        visitorBackup = dispatcher.visitorMode
        realEnvReady = true
    }
    //浏览模式：跳过水印
    useMainCvsDispatcher().visitorMode = true
    //满画布伪块：关闭点/团/链接的视口剔除（本页没有编辑器的画布块）
    useCvsBlocksControlStore().blocksControl = [{
        idx: 0, leftRatio: 0, topRatio: 0, widthRatio: 1, heightRatio: 1,
        canvasWidth: saveStore.cvsWidth, canvasHeight: saveStore.cvsHeight, key: 0
    }]
    const w = saveStore.cvsWidth
    const h = saveStore.cvsHeight
    const s = Math.min(1, realCanvasLimit / w, realCanvasLimit / h)
    realCanvasW.value = Math.max(1, Math.round(w * s))
    realCanvasH.value = Math.max(1, Math.round(h * s))
    return { scale: s }
}

/**
 * 实战模式参数应用：全局层写 config.staStyleParams（lab key），单元层写每个
 * 控制点的 staStyleParams——两层合起来覆盖任意 scope 的声明参数（resolve 对
 * scope='global' 只认全局层、'unit' 只认单元层，同值双层传入即全覆盖），走编辑器
 * 同一决议/失效路径（团外层指纹含全部点 staStyleParams，点/链接经沙箱内部 stamp）。
 * setupRealEnv 每次重载存档，点级写入随重跑刷新；无声明时清理 lab key 全局值。
 */
function applyLabRealParams(key: string, file: string) {
    const cs = useConfigStore()
    const decls = declsByFile[file] ?? []
    if (decls.length === 0) {
        if (cs.config.staStyleParams)
            delete cs.config.staStyleParams[key]
        return
    }
    const vals = paramsByFile[file]
    const effective = resolveStyleParams(decls, vals, vals)
    cs.config.staStyleParams = { ...cs.config.staStyleParams, [key]: { ...effective } }
    const save = useSaveStore().save
    if (!save)
        return
    for (const pt of save.points)
        pt.staStyleParams = { ...effective }
}

async function renderRealEntry(e: StyleEntry, scale: number, token: number) {
    const canvas = realCanvases.get(e.file)
    if (!canvas)
        throw new Error('画布未就绪')
    const code = codeOf(e.file)
    if (!code)
        throw new Error(`样式文件缺失：styles/${e.file}`)
    const key = 'lab:' + e.file
    const cs = useConfigStore()
    const dispatcher = useMainCvsDispatcher()
    let firstUpdate: () => void = () => {}
    const firstUpdateP = new Promise<void>(res => { firstUpdate = res })
    const draw = () => {
        //已被新一轮运行取代时不画：避免旧样式 fail() 的重绘覆盖新样式的帧
        if (token !== realRunToken)
            return
        const ctx2d = canvas.getContext('2d')
        if (!ctx2d)
            return
        ctx2d.fillStyle = cs.config.bgColor
        ctx2d.fillRect(0, 0, canvas.width, canvas.height)
        dispatcher.renderMainCvs({
            ctx: new CvsContext(new CvsBlock(scale, 0, 0, ctx2d)),
            suppressRenderedCallback: true
        })
    }
    //切换条目（或已 errored）才销毁重建；同一样式重跑复用常驻会话，仅重接 onUpdate 闭包
    let style: SandboxedStaStyle
    if (activeRealKey !== key || activeRealStyle?.state === 'errored') {
        activeRealStyle?.dispose()
        if (activeRealKey)
            unregisterStaStyle(activeRealKey)
        style = await createSandboxedStaStyle(code, key, {
            onUpdate: () => { firstUpdate(); draw() }
        })
        activeRealStyle = style
        activeRealKey = key
        if (token !== realRunToken) {
            style.dispose()
            activeRealStyle = undefined
            activeRealKey = ''
            return
        }
    } else {
        //走到这里必有常驻会话：activeRealKey === key 只在上一分支赋值过
        style = activeRealStyle!
        style.setOnUpdate(() => { firstUpdate(); draw() })
    }
    cs.config.staStyleChain = [key]
    applyLabRealParams(key, e.file)
    //首帧：录制未到达时 default 兜底并积累录制请求；有在途录制则等其到达后由
    //onUpdate 重绘（样式常驻，迟到/重录都会补画；invoke 自带 10s 调用超时，
    //失败经 fail() 也会触发 onUpdate，不会悬挂）。无可录单元（如空存档）时
    //首帧即终帧，直接完成——不再设固定超时的硬门槛
    draw()
    if (style.hasPendingRecordings())
        await firstUpdateP
    if (token !== realRunToken)
        return
    if (style.state === 'errored')
        throw new Error(style.errorMessage || '沙箱样式出错，已回退 default')
}

async function runReal() {
    const token = ++realRunToken
    const e = activeEntry.value
    if (!e)
        return
    await ensureDecls(e.file)
    if (token !== realRunToken)
        return
    const { scale } = setupRealEnv()
    //画布尺寸是响应式属性：等本 tick 应用（属性变更会清空画布内容）后再开始绘制
    await nextTick()
    e.realState = 'loading'
    e.realError = undefined
    try {
        await renderRealEntry(e, scale, token)
        if (token !== realRunToken)
            return
        e.realState = 'ok'
    } catch (err) {
        e.realState = 'error'
        e.realError = err instanceof Error ? err.message : String(err)
    }
}

async function switchMode(m: LabMode) {
    if (m === 'real' && !hasPreviewSave)
        return
    if (mode.value === m)
        return
    mode.value = m
    localStorage.setItem(lsKeyMode, m)
    if (m === 'real') {
        await nextTick()
        await runReal()
    } else if (m === 'avatar') {
        realRunToken++
        await runAvatar()
    } else {
        realRunToken++
        //从实战模式进入时原子样例可能尚未录制过，补跑一次
        const e = activeEntry.value
        if (e && e.state !== 'ok')
            await runEntry(e)
    }
}

function cleanupRealEnv() {
    realRunToken++
    activeRealStyle?.dispose()
    activeRealStyle = undefined
    activeRealKey = ''
    for (const e of entries)
        unregisterStaStyle('lab:' + e.file)
    if (realEnvReady) {
        useConfigStore().config.staStyleChain = chainBackup
        //清理 lab 写入的全局参数值，避免残留污染用户配置
        const sp = useConfigStore().config.staStyleParams
        if (sp)
            for (const e of entries)
                delete sp['lab:' + e.file]
        useMainCvsDispatcher().visitorMode = visitorBackup
        useCvsBlocksControlStore().clearItems()
        realEnvReady = false
    }
}
//画廊页全屏使用（同 Editor）：隐藏站点顶部栏/页脚，离开时恢复
const { topbarShow } = storeToRefs(useUniqueComponentsStore())
onBeforeMount(() => { topbarShow.value = false })
onBeforeUnmount(() => {
    topbarShow.value = true
    if (paramRerenderTimer)
        clearTimeout(paramRerenderTimer)
    cleanupRealEnv()
})

onMounted(() => {
    void ensureDecls(activeFile.value)
    if (mode.value === 'real')
        void runReal()
    else if (mode.value === 'avatar')
        void runAvatar()
    else if (activeEntry.value)
        void runEntry(activeEntry.value)
})
</script>

<template>
    <div class="staStyleLab">
        <div class="labHead">
            <h1>车站样式画廊</h1>
            <div class="modeSwitch">
                <button :class="mode === 'avatar' ? 'confirm' : 'off'" @click="switchMode('avatar')">资源头像</button>
                <button :class="mode === 'atomic' ? 'confirm' : 'off'" @click="switchMode('atomic')">原子样例</button>
                <button v-if="hasPreviewSave" :class="mode === 'real' ? 'confirm' : 'off'" @click="switchMode('real')">实战存档</button>
            </div>
            <div class="styleSwitch">
                <select class="styleSelect" :value="activeFile"
                    @change="selectStyle(($event.target as HTMLSelectElement).value)">
                    <option v-for="e in entries" :key="e.file" :value="e.file">{{ e.name }}</option>
                </select>
            </div>
            <div v-if="declsLoading || activeDecls.length > 0" class="paramPanel">
                <div class="paramPanelTitle">参数<span class="paramPanelHint">仅本页预览 · 未设置项取默认值</span></div>
                <div v-if="activeDecls.length === 0" class="paramPanelLoading">加载参数声明…</div>
                <StyleParamsForm v-else :decls="activeDecls" :values="activeParams"
                    :fallbacks="paramDefaults" fallback-label="默认" show-defaults cluster-badges
                    @set="onParamSet" @unset="onParamUnset" />
            </div>
            <div class="labNote">
                <template v-if="mode === 'avatar'">
                    上传资源时使用的正方形缩略图：固定内置预览存档整帧渲染（含线路底衬），
                    与编辑器"车站样式"编辑弹窗的预览、上传缩略图、lab 的 @avatar.png 同一场景。
                </template>
                <template v-else-if="mode === 'atomic'">
                    当前样式 × 共享样例库全场景（点 12 / 团 3×2 帧 / 链接 6）。
                    defer 槽位显示 default 兜底内容（= 编辑器实际所见）；显式 none 为空白。
                    修改样式文件后本页自动刷新。
                </template>
                <template v-else>
                    以真实存档 staStyleLab/preview.save.json 整帧渲染
                    （与编辑器同一 renderMainCvs 路径，含线路/地形/站名），文件保存后本页自动刷新。
                    <b>存档勿过大</b>——本页用于关注局部效果，每个样式都要整帧渲染一遍，大存档会很慢。
                </template>
            </div>
        </div>
        <div v-if="activeEntry" class="styleSection">
            <div class="styleTitle">{{ activeEntry.name }}<span class="styleFile">{{ activeEntry.file }}</span></div>
            <div v-if="activeEntry.description" class="styleDesc">{{ activeEntry.description }}</div>
            <template v-if="mode === 'avatar'">
                <div v-if="activeEntry.avatarState === 'error'" class="styleError">{{ activeEntry.avatarError }}</div>
                <canvas v-show="activeEntry.avatarState !== 'error'"
                    :ref="el => activeEntry && bindAvatarCanvas(el, activeEntry)"
                    :width="staStyleAvatarSize" :height="staStyleAvatarSize" class="avatarCanvas"></canvas>
                <div v-if="activeEntry.avatarState === 'loading'" class="styleState">渲染中…</div>
            </template>
            <template v-else-if="mode === 'atomic'">
                <div v-if="activeEntry.state === 'loading'" class="styleState">加载中…</div>
                <div v-else-if="activeEntry.state === 'error'" class="styleError">{{ activeEntry.error }}</div>
                <div v-else class="cellGrid">
                    <div v-for="(cell, ci) in activeEntry.cells" :key="ci" class="cell">
                        <div class="cellLabel">{{ cell.title }}</div>
                        <canvas :ref="el => drawCell(el, cell)" :width="cellSize" :height="cellSize"></canvas>
                    </div>
                </div>
            </template>
            <template v-else>
                <div v-if="activeEntry.realState === 'error'" class="styleError">{{ activeEntry.realError }}</div>
                <canvas v-show="activeEntry.realState !== 'error'" :ref="el => activeEntry && bindRealCanvas(el, activeEntry)"
                    :width="realCanvasW" :height="realCanvasH" class="realCanvas"></canvas>
                <div v-if="activeEntry.realState === 'loading'" class="styleState">渲染中…</div>
            </template>
        </div>
    </div>
</template>

<style scoped lang="scss">
.staStyleLab{
    padding: 20px 10px 60px;
    .labHead{
        h1{
            font-size: 20px;
            margin: 0 0 6px;
        }
        .modeSwitch{
            margin: 6px 0;
        }
        .styleSwitch{
            margin: 6px 0;
            .styleSelect{
                margin: 0px;
                width: 100%;
                max-width: 420px;
                font-size: 14px;
                padding: 4px 6px;
            }
        }
        .paramPanel{
            margin: 10px 0;
            padding: 8px;
            border: 1px solid #ddd;
            border-radius: 6px;
            background-color: #fafafa;
            .paramPanelTitle{
                font-size: 13px;
                font-weight: bold;
                margin-bottom: 6px;
                display: flex;
                align-items: baseline;
                gap: 8px;
                .paramPanelHint{
                    font-size: 11px;
                    font-weight: normal;
                    color: #999;
                }
            }
            .paramPanelLoading{
                font-size: 12px;
                color: #888;
            }
        }
        .labNote{
            font-size: 13px;
            color: #666;
            line-height: 1.6;
        }
    }
    .styleSection{
        margin-top: 28px;
        border-top: 1px solid #ddd;
        padding-top: 10px;
        .styleTitle{
            font-size: 16px;
            font-weight: bold;
            .styleFile{
                margin-left: 8px;
                font-size: 12px;
                font-weight: normal;
                color: #999;
            }
        }
        .styleDesc{
            margin-top: 4px;
            font-size: 12px;
            color: #888;
            line-height: 1.6;
        }
        .styleState{
            margin-top: 10px;
            color: #888;
        }
        .styleError{
            margin-top: 10px;
            color: #cc0000;
            font-size: 13px;
            white-space: pre-wrap;
        }
        .cellGrid{
            margin-top: 10px;
            display: grid;
            grid-template-columns: repeat(auto-fill, 160px);
            gap: 8px;
            .cell{
                .cellLabel{
                    font-size: 11px;
                    color: #666;
                    margin-bottom: 2px;
                }
                canvas{
                    display: block;
                    border: 1px solid #ddd;
                    border-radius: 4px;
                }
            }
        }
        .realCanvas{
            margin-top: 10px;
            display: block;
            width: 100%;
            border: 1px solid #ddd;
            border-radius: 4px;
        }
        .avatarCanvas{
            margin-top: 10px;
            display: block;
            border: 1px solid #ddd;
            border-radius: 4px;
        }
    }
}
@media (orientation: landscape){
    .staStyleLab{
        display: flex;
        gap: 24px;
        //左右两栏各自独立上下滚动（参数项很多时右侧预览始终可达）：
        //根容器撑满外层（.main 有确定高度），两列各自 overflow-y
        height: 100%;
        box-sizing: border-box;
        padding-bottom: 20px;
        overflow: hidden;
        .labHead{
            flex: 0 0 320px;
            min-height: 0;
            overflow-y: auto;
        }
        .styleSection{
            flex: 1;
            min-width: 0;
            min-height: 0;
            overflow-y: auto;
            margin-top: 0;
            border-top: none;
            padding-top: 0;
        }
    }
}
</style>
