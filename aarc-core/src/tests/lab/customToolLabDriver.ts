// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import {
    buildSandboxToolCode, CustomToolSessionLike
} from 'aarc-core/models/customTool/sandboxHost'
import { validateToolFilePayload, validateToolSelectPayload, validateToolFocusViewPayload } from 'aarc-core/models/customTool/validate'
import { CUSTOM_TOOL_LAYERS, CustomToolLayer, ToolFileEntry, ToolFilePayload, ToolSelectPayload, ToolFocusViewPayload } from 'aarc-core/models/customTool/types'
import { applyToolSelect, applyToolFocusView } from 'aarc-core/models/customTool/applyViewOps'
import { bumpToolDataEpoch } from 'aarc-core/models/customTool/epoch'
import { renderActiveToolsAt, renderCustomToolsAt } from 'aarc-core/models/customTool/render'
import {
    setCustomToolApplyDepsForTest, setCustomToolCodeFetcherForTest,
    setCustomToolSessionFactory, useCustomToolStore
} from 'aarc-core/models/stores/customToolStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useSelectionStore } from 'aarc-core/models/stores/selectionStore'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { Save } from 'aarc-core/models/save'
import { customToolRegistryKeyOf } from 'aarc-core/models/customTool/registry'
import { registerLabCjkFont } from './labCjkFont'
import { setRecImageLoader } from 'aarc-core/models/cvs/recordCanvas/imgCache'
import { ensureDomStub } from '../helpers/domStub'
import { createTestPinia } from '../helpers/piniaTestHelper'

/**
 * 自定义工具 lab 驱动（docs/diy-custom-tool/README.md，CUSTOMTOOL_LAB_DIR 驱动）：
 * 对 tools/*.json 的每个工具脚本，用与单测相同的本地 eval 会话（真实
 * prelude/epilogue）走完整宿主通路，四项行为全部 headless 验证——
 *  ①主画布：renderCustomToolsAt 声明锚点（miss→settle→回放，errored 即失败）；
 *  ②active 画布：renderActiveToolsAt（注入激活点+多选，验证 frame.selection 通路与实时签名）；
 *  ③文件产出：runAction 触发，emitFile/返回 files 双通道均经真实校验器；
 *  ④操作存档：runAction 的 saveOps 真实应用（原子 patch），并 diff 校验
 *    "应用 N 项 → 存档恰好有变化" 与 id 稳定性（协作 diff 命门）。
 * 存档用调用方给的样例（内置原子样例或 customToolLab/preview.save.json 实战档）。
 */

/**
 * node 环境无 OffscreenCanvas：与 staStyleLabDriver 同款垫片（@napi-rs/canvas +
 * CJK 字体），另接 recordCanvas 的 data URL 图片解码（drawImage/createPattern
 * 回放用）。幂等；安装失败不阻断（相关用例报错进报告）。
 */
let offscreenShimReady: Promise<void> | undefined
export function ensureCustomToolLabEnv(): Promise<void> {
    offscreenShimReady ??= (async () => {
        if (typeof (globalThis as Record<string, unknown>).OffscreenCanvas !== 'function') {
            await registerLabCjkFont()
            const { createCanvas, Image } = await import('@napi-rs/canvas')
            ;(globalThis as Record<string, unknown>).OffscreenCanvas = class {
                private readonly cvs
                constructor(readonly width: number, readonly height: number) {
                    this.cvs = createCanvas(width, height)
                }
                getContext(type: '2d') { return this.cvs.getContext(type) }
            }
            //recordCanvas 图片缓存的 data URL 解码：node 无 Image，用 @napi-rs/canvas 的 Image（同步解码）
            setRecImageLoader((dataUrl) => {
                const img = new Image()
                img.src = dataUrl
                return img as unknown as CanvasImageSource
            })
        }
    })()
    return offscreenShimReady
}

/** 绘制阶段标签：PNG 模块按阶段取画布（每阶段 miss/回放会多次取 ctx，以最后一次为准） */
export type LabToolPhase = 'main' | 'active'

/**
 * ctx 来源：驱动每个绘制阶段调用一次（miss 与命中回放会各调用一次，同阶段共享）。
 * 校验态（无 PNG）传 stub 工厂（见 customToolLab.test.ts 的 makeAbsorbCtx）；
 * 出图态传 @napi-rs/canvas 的真实 CvsContext 工厂（见 customToolLabPng.ts）。
 */
export type LabToolCtxFactory = (phase: LabToolPhase) => CvsContext

/** 计数转发代理：包一层 CvsContext，记录回放实际发出的方法调用数（console 报告用） */
function countingCtx(raw: CvsContext, counter: { n: number }): CvsContext {
    return new Proxy(raw, {
        get(t, p, r) {
            const v = Reflect.get(t, p, r)
            if (typeof v === 'function')
                return (...args: unknown[]) => { counter.n++; return (v as (...a: unknown[]) => unknown).apply(t, args) }
            return v
        }
    }) as CvsContext
}

export interface LabToolActionResult {
    name: string
    /** runAction 出错（action 抛错/校验失败/应用失败；save 未变或已整体拒绝） */
    error?: string
    /** saveOps 应用数（无 saveOps 缺省；0 = 合法空操作集） */
    applied?: number
    /** 应用后 diff 出的实际变化元素数（applied>0 时应 ≥1） */
    changedElts?: number
    /** 本次产出的文件数（返回 files + emitFile 双通道合计） */
    files?: number
}

export interface LabToolEmittedFile extends ToolFileEntry {
    /** 原始载荷（PNG 模式落盘用） */
    payload: ToolFilePayload
}

export interface LabToolDrawResult {
    /** 该工具是否声明了本通路 */
    declared: boolean
    /** 回放发出的方法调用数（0 = 空录制/不画，合法） */
    calls: number
}

export interface LabToolReport {
    id: string
    displayName: string
    layer?: CustomToolLayer
    /** 加载即失败（脚本顶层错误/握手失败）时各绘制/动作项不再执行 */
    loadError?: string
    /** ①主画布锚点回放结果（未声明该层时 declared=false） */
    main: LabToolDrawResult
    mainError?: string
    /** ②activeOverlay 回放结果 */
    active: LabToolDrawResult
    activeError?: string
    /** ③④逐按钮 action 的 runAction 验证结果 */
    actions: LabToolActionResult[]
    /** saveOps 应用前后各元素 id 序列是否稳定（不稳定 = 致命错误） */
    idStable: boolean
    /** ③双通道（emitFile api + action 返回 files）收集到的全部文件（含载荷） */
    emittedFiles: LabToolEmittedFile[]
    /** §12 视图状态 apis 调用计数（toolHost.select/focusView 真实应用） */
    viewOps: { selects: number, focusViews: number }
}

/** 报告中的全部错误，空数组 = 通过 */
export function labToolErrors(report: LabToolReport): string[] {
    const errs: string[] = []
    if (report.loadError)
        errs.push(`加载: ${report.loadError}`)
    if (report.mainError)
        errs.push(`主画布: ${report.mainError}`)
    if (report.activeError)
        errs.push(`active画布: ${report.activeError}`)
    for (const a of report.actions) {
        if (a.error)
            errs.push(`action(${a.name}): ${a.error}`)
        else if (a.applied !== undefined && a.applied > 0 && !a.changedElts)
            errs.push(`action(${a.name}): saveOps 报告已应用 ${a.applied} 项但存档无变化（脚本可能输出无效 patch）`)
    }
    if (!report.idStable)
        errs.push('操作存档: 应用 saveOps 后元素 id 序列发生变化（id 稳定是协作 diff 的命门）')
    return errs
}

/** 本地 eval 会话工厂（真实 prelude/epilogue）；toolHost 三 api 全接真实实现：
 *  emitFile 收集进 emitted（真实校验器）；§12 select/focusView 真实应用视图状态
 *  （applyViewOps，id 预检失败 throw → 沙箱侧 rejection → 该 action 报错进报告） */
function labSessionFactory(emitted: { name: string, file: ToolFilePayload }[], viewOps: { selects: number, focusViews: number }) {
    return (code: string, onFatal: (msg: string) => void): CustomToolSessionLike => {
        const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
        try {
            const full = buildSandboxToolCode(code)
            const fn = new Function('register', 'toolHost', `return (async function(){ ${full} })()`)
            const done = (fn as (r: (n: string, o: never) => void, h: unknown) => Promise<void>)(
                (n, o) => { registered[n] = o },
                {
                    emitFile: (name: unknown, file: unknown) => {
                        const err = validateToolFilePayload(name, file)
                        if (err)
                            throw new Error(err)
                        emitted.push({ name: name as string, file: file as ToolFilePayload })
                    },
                    select: (payload: unknown) => {
                        const err = validateToolSelectPayload(payload)
                        if (err)
                            throw new Error(err)
                        applyToolSelect(payload as ToolSelectPayload)
                        viewOps.selects++
                    },
                    focusView: (payload: unknown) => {
                        const err = validateToolFocusViewPayload(payload)
                        if (err)
                            throw new Error(err)
                        applyToolFocusView(payload as ToolFocusViewPayload)
                        viewOps.focusViews++
                    }
                })
            done.catch(e => onFatal(e instanceof Error ? e.message : String(e)))
        } catch (e) {
            onFatal(e instanceof Error ? e.message : String(e))
        }
        return {
            async invoke(path: string, ...args: unknown[]) {
                const parts = path.split('.')
                let target: unknown = registered[parts[0]]
                for (let i = 1; i < parts.length; i++)
                    target = (target as Record<string, unknown>)?.[parts[i]]
                if (typeof target !== 'function')
                    throw new Error('未知路径: ' + path)
                return (target as (...a: unknown[]) => unknown)(...args)
            },
            terminate() { }
        }
    }
}

/** 各元素数组的逐元素 JSON 快照（diff "实际变化元素数"用） */
type EltsSnapshot = Record<'point' | 'line' | 'lineGroup' | 'textTag', string[]>
function snapshotElts(save: Save): EltsSnapshot {
    return {
        point: save.points.map(p => JSON.stringify(p)),
        line: save.lines.map(l => JSON.stringify(l)),
        lineGroup: (save.lineGroups ?? []).map(l => JSON.stringify(l)),
        textTag: save.textTags.map(t => JSON.stringify(t)),
    }
}
function countChangedElts(before: EltsSnapshot, after: EltsSnapshot): number {
    let n = 0
    for (const k of Object.keys(before) as (keyof EltsSnapshot)[]) {
        const a = before[k], b = after[k]
        const len = Math.max(a.length, b.length)
        for (let i = 0; i < len; i++)
            if (a[i] !== b[i])
                n++
    }
    return n
}
/** id 序列指纹（稳定性校验：patch 不允许改 id/增删元素） */
function idsFingerprint(save: Save): string {
    return JSON.stringify({
        p: save.points.map(p => p.id),
        l: save.lines.map(l => l.id),
        g: (save.lineGroups ?? []).map(l => l.id),
        t: save.textTags.map(t => t.id),
    })
}

/**
 * 跑一个工具脚本的全部四项行为验证。每个工具独立 pinia + 独立存档副本
 * （action 会真实修改存档，不能跨工具共享）。save 由调用方构造（原子样例或实战档），
 * 本函数内不再深拷贝——同一 report 内四项行为共享同一存档实例（先绘制后动作，
 * 与编辑器内"编辑中画 → 点按钮应用"的顺序一致）。
 * 任何全局注入（fetcher/sessionFactory/applyDeps）在 finally 复位。
 */
export async function runCustomToolLab(code: string, save: Save, makeCtx: LabToolCtxFactory): Promise<LabToolReport> {
    await ensureCustomToolLabEnv()
    ensureDomStub()
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = save
    useConfigStore().readConfigFromSave()
    saveStore.ensureLinesOrdered()
    bumpToolDataEpoch()

    const entryId = 1
    const key = customToolRegistryKeyOf(entryId)
    const emitted: { name: string, file: ToolFilePayload }[] = []
    const viewOps = { selects: 0, focusViews: 0 }
    const mainCounter = { n: 0 }
    const activeCounter = { n: 0 }
    const report: LabToolReport = {
        id: '', displayName: '', mainError: undefined, activeError: undefined,
        main: { declared: false, calls: 0 },
        active: { declared: false, calls: 0 },
        actions: [], idStable: true, emittedFiles: [],
        viewOps,
    }
    setCustomToolCodeFetcherForTest(async () => JSON.stringify([{ name: '', code }]))
    setCustomToolSessionFactory(labSessionFactory(emitted, viewOps))
    //applyDeps：node 无真实渲染管线——reset/relaunch 真实调用会拉起重多派生 store，
    //headless 下既无必要亦无画布；以 no-op 替身验证"校验+原子 patch"核心（与单测同口径）
    setCustomToolApplyDepsForTest({ reset() { }, relaunch: async () => { }, render() { } })
    save.customTools = [{ id: entryId, name: 'lab', url: 'lab-tool' }]
    const store = useCustomToolStore()
    const idsBefore = idsFingerprint(save)
    try {
        await store.ensureAllLoaded()
        const status = store.getStatusOf(entryId)
        const tool = store.getLoaded(key)
        if (!tool || status?.state === 'errored') {
            report.loadError = status?.errorMessage ?? '工具未加载'
            report.idStable = idsFingerprint(save) === idsBefore
            return report
        }
        report.id = tool.id
        report.displayName = tool.displayName
        report.layer = tool.layer

        // ===== ①主画布：声明锚点 → miss → settle → 命中回放 =====
        if (tool.layer && (CUSTOM_TOOL_LAYERS as readonly string[]).includes(tool.layer)) {
            report.main.declared = true
            bumpToolDataEpoch()
            renderCustomToolsAt(tool.layer, countingCtx(makeCtx('main'), mainCounter))
            await tool.whenDrawSettled()
            if (tool.state === 'errored')
                report.mainError = tool.errorMessage ?? '绘制后工具降级 errored'
            renderCustomToolsAt(tool.layer, countingCtx(makeCtx('main'), mainCounter))
            report.main.calls = mainCounter.n
        }

        // ===== ②active 画布：注入激活点+多选 → 实时签名通路回放 =====
        if (tool.layer === 'activeOverlay') {
            report.active.declared = true
            const env = useEnvStore()
            if (save.points[0])
                env.activePt = save.points[0]
            if (save.points[1])
                useSelectionStore().selected.add(save.points[1])
            else if (save.points[0])
                useSelectionStore().selected.add(save.points[0])
            renderActiveToolsAt(countingCtx(makeCtx('active'), activeCounter))
            await tool.whenDrawSettled()
            if (tool.state === 'errored')
                report.activeError = tool.errorMessage ?? 'active 绘制后工具降级 errored'
            renderActiveToolsAt(countingCtx(makeCtx('active'), activeCounter))
            report.active.calls = activeCounter.n
        }

        // ===== ③④逐按钮 action：runAction 真实应用 saveOps / 产出文件 =====
        // ui 声明可能被前一个 action 动态替换（新按钮加入）——按名去重逐轮取未按过的
        // action，与编辑器"用户逐个点按钮"行为一致；16 轮上限防失控脚本刷按钮
        const pressed = new Set<string>()
        for (let i = 0; i < 16; i++) {
            const decls = store.getLoaded(key)?.uiDecls ?? []
            const action = decls.find(d => d.kind === 'action' && !pressed.has(d.name))
            if (!action)
                break
            pressed.add(action.name)
            const eltsBefore = snapshotElts(save)
            const r = await store.runAction(key, action.name)
            if (r.error) {
                report.actions.push({ name: action.name, error: r.error })
            } else {
                const changedElts = countChangedElts(eltsBefore, snapshotElts(save))
                //本次文件增量 = store 文件列表 + emitFile 收集器的合计变化
                report.actions.push({
                    name: action.name,
                    applied: r.applied,
                    changedElts,
                    files: r.files ?? 0,
                })
            }
        }
        report.idStable = idsFingerprint(save) === idsBefore
        //文件汇总（store 文件列表 + emitFile 双通道；store 侧含同名覆盖后的最终形态）
        const storeFiles = store.filesOf(key)
        const seen = new Set<string>()
        for (const f of [...storeFiles].reverse()) {
            const payload: ToolFilePayload = { type: f.type, dataUrl: f.dataUrl, content: f.content }
            report.emittedFiles.push({ ...f, payload })
            seen.add(f.name)
        }
        for (const e of emitted) {
            if (seen.has(e.name))
                continue
            report.emittedFiles.push({
                name: e.name, type: e.file.type, size: (e.file.dataUrl ?? e.file.content ?? '').length,
                time: 0, payload: e.file,
            })
        }
    } finally {
        store.disposeAll()
        setCustomToolCodeFetcherForTest(undefined)
        setCustomToolSessionFactory(undefined)
        setCustomToolApplyDepsForTest(undefined)
    }
    return report
}
