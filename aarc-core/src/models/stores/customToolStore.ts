// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";
import { useSaveStore } from "./saveStore";
import { useConfigStore } from "./configStore";
import { convertToProxyUrlIfNeeded } from "aarc-core/utils/urlUtils/proxyUrl";
import {
    createSandboxedCustomTool, CreateSandboxedCustomToolOptions, customToolUpdateRerender, SandboxedCustomTool
} from "../customTool/sandboxHost";
import { applyCustomToolSaveOps, ApplySaveOpsDeps } from "../customTool/applySaveOps";
import { applyToolSelect, applyToolFocusView } from "../customTool/applyViewOps";
import { getToolData } from "../customTool/collect";
import { normalizeToolValues, ToolUiDecl, ToolValues } from "../cvs/recordCanvas/toolUi";
import { customToolRegistryKeyOf, unregisterCustomTool } from "../customTool/registry";
import { TOOL_FILE_COUNT_LIMIT } from "../customTool/validate";
import { ToolFileEntry, ToolFilePayload } from "../customTool/types";

let sessionFactoryOverride: CreateSandboxedCustomToolOptions['sessionFactory']
/** 测试注入的会话工厂（替代真实 iframe 沙箱）；生产环境勿用 */
export function setCustomToolSessionFactory(f: CreateSandboxedCustomToolOptions['sessionFactory']) {
    sessionFactoryOverride = f
}

let applyDepsOverride: ApplySaveOpsDeps | undefined
/** 测试注入的 saveOps 应用依赖（替代 resetter/dispatcher 真实副作用）；生产环境勿用 */
export function setCustomToolApplyDepsForTest(d: ApplySaveOpsDeps | undefined) {
    applyDepsOverride = d
}

/** 拉取工具代码文本（含 JSON 包装的体积上限，对齐 dataSource 样式脚本的 256KB 档） */
const maxToolCodeBytes = 256 * 1024
/** 单次拉取超时（网络/固定链接可能不可达；超时按条隔离 errored，不悬挂装配） */
const toolFetchTimeoutMs = 15000

type CustomToolCodeFetcher = (url: string) => Promise<string>
let codeFetcherOverride: CustomToolCodeFetcher | undefined
/** 测试注入的代码拉取器（替代真实 fetch）；生产环境勿用 */
export function setCustomToolCodeFetcherForTest(f: CustomToolCodeFetcher | undefined) {
    codeFetcherOverride = f
}

/** 默认代码拉取：fetch + 超时中止 + 体积上限，返回响应文本 */
async function defaultCodeFetcher(url: string): Promise<string> {
    const proxiedUrl = convertToProxyUrlIfNeeded(url, 'json')
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), toolFetchTimeoutMs)
    try {
        const res = await fetch(proxiedUrl, { cache: 'no-cache', signal: ctrl.signal })
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`)
        const text = await res.text()
        if (text.length > maxToolCodeBytes)
            throw new Error(`脚本过大(${text.length}B)，上限${maxToolCodeBytes / 1024}KB`)
        return text
    } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError')
            throw new Error(`加载超时（${toolFetchTimeoutMs / 1000}s）`)
        throw e
    } finally {
        clearTimeout(timer)
    }
}
function fetchToolCode(url: string): Promise<string> {
    return (codeFetcherOverride ?? defaultCodeFetcher)(url)
}

/**
 * 从拉取到的工具资源文本中解出脚本本体：上传格式是 JSON 包装
 * `[{ name, code, ...元数据 }]`（单元素数组，与 dataSource 合并格式同构）——
 * 宽容解析（数组取首元素 code / 对象取 code / 非 JSON 视为脚本原文），
 * 解不出非空 code 即抛错（按条隔离 errored）。
 */
function unpackToolCode(text: string, entry: { name?: string, id: number }): string {
    let code: unknown = undefined
    const trimmed = text.trim()
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
            const parsed: unknown = JSON.parse(trimmed)
            if (Array.isArray(parsed))
                code = (parsed[0] as Record<string, unknown> | undefined)?.code
            else if (parsed && typeof parsed === 'object')
                code = (parsed as Record<string, unknown>).code
        } catch {
            code = undefined
        }
    }
    if (code === undefined)
        code = text
    if (typeof code !== 'string' || !code.trim())
        throw new Error(`工具资源缺少脚本本体（${entry.name ?? entry.id}）`)
    return code
}

export interface CustomToolEntryStatus {
    key: string
    entryId: number
    state: 'loading' | 'ready' | 'errored'
    errorMessage?: string
}

export interface ToolActionSummary {
    /** saveOps 应用数量（无 saveOps 时缺省） */
    applied?: number
    /** 产出文件数 */
    files?: number
    /** 出错信息（action 抛错/校验失败/应用失败；此时 save 未变或已整体拒绝） */
    error?: string
}

/**
 * 自定义工具资源加载器 + 运行态（docs/diy-custom-tool/README.md §10 批次 A/B、
 * 2026-11-18 拍板改型：条目引用化 + 值持久化）。
 * 加载：save.customTools 是 [{id, name, url}] 引用（代码本体不入存档，像 icon），
 * 逐条按 url 拉取工具 JSON → 建沙箱（url 快照增量重载、逐条失败隔离、拉取超时
 * 按条 errored 展示在工具箱区域标题）。禁用的工具（config.customToolDisabled）
 * 不加载。
 * 运行态：values 持久化在 config.customToolParams（注册表 key → 值，随存档/协作），
 * files（emitFile 产出，同名覆盖，内存态）、runAction（按钮处理流程唯一入口——
 * §5.3 触发纪律：saveOps 应用通路只有这里可达）。
 */
export const useCustomToolStore = defineStore('customToolStore', () => {
    const saveStore = useSaveStore()
    /** 已加载工具：注册 key → 实例与加载时的 url 快照（变化检测用） */
    const loaded = new Map<string, { tool: SandboxedCustomTool, url: string }>()
    /** 各条目状态（UI 展示用，响应式；加载中/失败态显示在工具箱区域标题） */
    const statuses = ref<CustomToolEntryStatus[]>([])
    /** 产出文件：注册 key → 文件列表（同名覆盖，最新在前；内存态） */
    const files = ref<Record<string, ToolFileEntry[]>>({})
    /** action 在途 key（防重入：应用在途时重复点击直接报错返回） */
    const applying = new Set<string>()
    let ensureChain: Promise<void> = Promise.resolve()

    /** 操作值持久化 map（config.customToolParams；config 层类型内联为 unknown，此处收窄） */
    function valuesMap(): Record<string, ToolValues> {
        const config = useConfigStore().config
        config.customToolParams ??= {}
        return config.customToolParams as Record<string, ToolValues>
    }

    function setStatus(s: CustomToolEntryStatus) {
        const idx = statuses.value.findIndex(x => x.key === s.key)
        if (idx >= 0)
            statuses.value[idx] = s
        else
            statuses.value.push(s)
    }
    function removeStatus(key: string) {
        statuses.value = statuses.value.filter(x => x.key !== key)
    }

    /** 取工具的操作值：未初始化时按当前 ui 声明归一化（脚本读到的永远类型正确） */
    function valuesOf(key: string): ToolValues {
        const map = valuesMap()
        const existing = map[key]
        if (existing)
            return existing
        const decls = loaded.get(key)?.tool.uiDecls ?? []
        const v = normalizeToolValues(decls, undefined)
        map[key] = v
        return v
    }
    /** ui 动态替换后重建值（旧键丢弃、列表截断/补默认；写回持久化 map） */
    function renormalizeValues(key: string, decls: readonly ToolUiDecl[]) {
        valuesMap()[key] = normalizeToolValues(decls, valuesMap()[key])
    }

    /** emitFile 产出入列（同名覆盖；超上限丢弃最旧） */
    function addFile(key: string, name: string, file: ToolFilePayload) {
        const entry: ToolFileEntry = {
            name, type: file.type,
            dataUrl: file.dataUrl, content: file.content,
            size: (file.dataUrl ?? file.content ?? '').length,
            time: Date.now()
        }
        const list = (files.value[key] ?? []).filter(f => f.name !== name)
        list.unshift(entry)
        while (list.length > TOOL_FILE_COUNT_LIMIT)
            list.pop()
        files.value[key] = list
    }
    function filesOf(key: string): ToolFileEntry[] {
        return files.value[key] ?? []
    }
    function clearFiles(key: string) {
        delete files.value[key]
    }

    async function doEnsureAllLoaded() {
        const entries = saveStore.save?.customTools ?? []
        const disabled = new Set(useConfigStore().config.customToolDisabled ?? [])
        const wanted = new Map(entries
            .filter(e => !disabled.has(customToolRegistryKeyOf(e.id)))
            .map(e => [customToolRegistryKeyOf(e.id), e] as const))
        for (const [key, it] of [...loaded]) {
            if (!wanted.has(key)) {
                it.tool.dispose()
                unregisterCustomTool(key)
                loaded.delete(key)
                removeStatus(key)
                delete valuesMap()[key]
                delete files.value[key]
            }
        }
        await Promise.all([...wanted].map(async ([key, entry]) => {
            const existing = loaded.get(key)
            if (existing && existing.url === entry.url)
                return
            if (existing) {
                existing.tool.dispose()
                unregisterCustomTool(key)
                loaded.delete(key)
                delete files.value[key]
                //values 保留：url 变更重载不打断用户已填的操作值（归一化兜底类型）
            }
            setStatus({ key, entryId: entry.id, state: 'loading' })
            try {
                //引用化加载：按 url 动态拉取工具 JSON（[{name, code, ...}] 包装，
                //取第一条的 code 建沙箱；包装/多条的宽容解析在拉取侧不做，直接整文本入沙箱
                //——prelude 只认脚本本体，故此处须解包）
                const packedText = await fetchToolCode(entry.url)
                const code = unpackToolCode(packedText, entry)
                const tool = await createSandboxedCustomTool(code, key, {
                    sessionFactory: sessionFactoryOverride,
                    onFile: (name, file) => addFile(key, name, file),
                    //§12 视图状态 apis 的宿主实现（toolHost.select/focusView）
                    onSelect: (p) => applyToolSelect(p),
                    onFocusView: (p) => applyToolFocusView(p),
                    onUpdate: () => {
                        //状态同步（errored 降级展示）+ 绘制到达触发非编辑重绘
                        const st = statuses.value.find(x => x.key === key)
                        if (st) {
                            st.state = tool.state
                            st.errorMessage = tool.errorMessage
                        }
                        customToolUpdateRerender()
                    }
                })
                loaded.set(key, { tool, url: entry.url })
                //按声明归一化操作值（已有持久化值时保留并兜底类型）
                valuesMap()[key] = normalizeToolValues(tool.uiDecls, valuesMap()[key])
                setStatus({ key, entryId: entry.id, state: tool.state, errorMessage: tool.errorMessage })
            } catch (e) {
                console.warn(`[customTool] 工具"${entry.name ?? entry.id}"加载失败：`, e)
                setStatus({ key, entryId: entry.id, state: 'errored', errorMessage: e instanceof Error ? e.message : String(e) })
            }
        }))
    }

    /** 串行化的全量同步（新/改/删条目 → 注册表）；加载/远程 op/快照装填后调用 */
    function ensureAllLoaded(): Promise<void> {
        ensureChain = ensureChain.then(doEnsureAllLoaded)
        return ensureChain
    }

    /**
     * 按钮 action 处理流程的唯一入口（§5.3 触发纪律）：收集当前值与数据快照 →
     * invoke → 依次应用 saveOps（applyCustomToolSaveOps 的唯一调用方）/产出文件/
     * ui 替换。出错返回 error（save 未被部分修改），不抛出。
     */
    async function runAction(key: string, name: string): Promise<ToolActionSummary> {
        const it = loaded.get(key)
        if (!it)
            return { error: '工具未加载' }
        const tool = it.tool
        if (tool.state === 'errored')
            return { error: tool.errorMessage ?? '工具不可用' }
        if (applying.has(key))
            return { error: '上一次操作尚未完成' }
        applying.add(key)
        try {
            const v = valuesOf(key)
            const data = getToolData(tool.needs)
            const r = await tool.action(name, v, data)
            if (r.uiDecls) {
                tool.setUiDecls(r.uiDecls)
                renormalizeValues(key, r.uiDecls)
            }
            if (r.files)
                for (const f of r.files)
                    addFile(key, f.name, f.file)
            let applied: number | undefined
            if (r.saveOps)
                applied = await applyCustomToolSaveOps(r.saveOps, applyDepsOverride)
            return { applied, files: r.files?.length }
        } catch (e) {
            return { error: e instanceof Error ? e.message : String(e) }
        } finally {
            applying.delete(key)
        }
    }

    function disposeAll() {
        for (const [key, it] of loaded) {
            it.tool.dispose()
            unregisterCustomTool(key)
        }
        loaded.clear()
        statuses.value = []
        files.value = {}
    }
    /** 对齐 resetterStore 的 clearItems 约定 */
    function clearItems() {
        disposeAll()
    }

    function getStatusOf(entryId: number) {
        return statuses.value.find(s => s.entryId === entryId)
    }
    /** 测试/内部取用已加载实例 */
    function getLoaded(key: string) {
        return loaded.get(key)?.tool
    }

    return { statuses, files, ensureAllLoaded, disposeAll, clearItems, getStatusOf,
        valuesOf, renormalizeValues, addFile, filesOf, clearFiles, runAction, getLoaded }
})
