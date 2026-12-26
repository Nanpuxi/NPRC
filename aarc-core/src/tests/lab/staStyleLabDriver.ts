// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import {
    buildSandboxStyleCode, StaStyleSessionLike
} from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { registerLabCjkFont } from './labCjkFont'
import {
    StaClusterInfo, StaClusterZOrder, StaInstruction, StaLinkInfo, StaMeta, StaPointInfo, isStaUnitError
} from 'aarc-core/models/cvs/staStyle/types'
import { StaStyleScene } from 'aarc-core/models/cvs/staStyle/sceneCollect'
import { validateStaInstructions, validateStaMeta } from 'aarc-core/models/cvs/staStyle/validate'
import {
    resolveStyleParams, validateStyleParamDecls, StyleParamValues
} from 'aarc-core/models/cvs/recordCanvas/params'
import { setStaImageLoader } from 'aarc-core/models/cvs/staStyle/imgCache'
import {
    staStyleSamplePointScenarios, staStyleSampleClusterScenarios,
    staStyleSampleLinkScenarios, staStyleSampleFrames
} from 'aarc-core/models/cvs/staStyle/samples'

/**
 * 样式 lab 驱动（docs/diy-sta-style/ai-authoring.md 3.1）：
 * 用与 sandboxStaStyle.test.ts 相同的本地 eval 会话（真实 prelude/epilogue），
 * 驱动共享样例库的全部点/团/链接场景，逐场景收集执行/校验错误（不 fail-fast），
 * 供 staStyleLab.test.ts 断言与 labGalleryPng.ts 出图。
 * 样例均为纯数据（非响应式），直接传给批量入口（宿主 strip 是为剥离响应式代理）。
 */

/**
 * 注册 lab 用 CJK 字体的共享实现见 ./labCjkFont（sta/tag 两个 lab 共用一份
 * 候选列表，避免漂移）；本 driver 的 shim 与 labGalleryPng 均直接引用之。
 */

/** 与 sandboxHost 内部同形的槽位录制结构（未导出，lab 自定义） */
export interface LabSlotsRec {
    carpet: StaInstruction[]
    body: StaInstruction[]
    core: StaInstruction[]
    linkMark?: StaInstruction[]
    /** 顶层标记槽（2026-10-31 四层协议）；链接录制无此槽 */
    top?: StaInstruction[]
}

/**
 * node 环境无 OffscreenCanvas：样式脚本可自建测量画布（文档 4.1"红利"条，
 * 如 style-hub-name-box 的 measureText 实测站名框），lab 用 @napi-rs/canvas
 * 垫一个最小 OffscreenCanvas（仅 getContext('2d')），并注册 CJK 字体使中文
 * 站名的 measureText 得到真实宽度（字体注册必须在录制前完成）。幂等；安装
 * 失败不阻断——脚本如未做兜底会报错进报告。
 */
let offscreenShimReady: Promise<void> | undefined
function ensureOffscreenCanvasShim(): Promise<void> {
    offscreenShimReady ??= (async () => {
        if (typeof (globalThis as Record<string, unknown>).OffscreenCanvas === 'function')
            return
        await registerLabCjkFont()
        const { createCanvas } = await import('@napi-rs/canvas')
        ;(globalThis as Record<string, unknown>).OffscreenCanvas = class {
            private readonly cvs
            constructor(readonly width: number, readonly height: number) {
                this.cvs = createCanvas(width, height)
            }
            getContext(type: '2d') { return this.cvs.getContext(type) }
        }
        //drawImage 的 data URL 解码：node 无 Image，用 @napi-rs/canvas 的 Image（data URL 同步解码）
        const { Image } = await import('@napi-rs/canvas')
        setStaImageLoader((dataUrl) => {
            const img = new Image()
            img.src = dataUrl
            return img as unknown as CanvasImageSource
        })
    })()
    return offscreenShimReady
}

export interface LabUnit<T> {
    /** 场景名（samples.ts 的命名场景） */
    name: string
    value?: T
    error?: string
}

export interface LabClusterFrameResult {
    frameName: string
    units: LabUnit<LabSlotsRec>[]
}

export interface LabStyleReport {
    id: string
    displayName: string
    /** 参数声明校验错误（2026-11，diy-style-params：坏声明 = 测试红，创作期即可发现） */
    paramErrors: string[]
    points: LabUnit<StaInstruction[]>[]
    /** 团按帧场景分别跑（normal/transparent/exporting） */
    clusterFrames: LabClusterFrameResult[]
    links: LabUnit<LabSlotsRec>[]
    pointMetas: LabUnit<StaMeta>[]
    clusterMetas: LabUnit<StaMeta>[]
}

/** 报告中的全部错误（带场景标签），空数组 = 通过 */
export function labReportErrors(report: LabStyleReport): string[] {
    const errs: string[] = report.paramErrors.map(e => `参数声明: ${e}`)
    const push = (label: string, u: LabUnit<unknown>) => {
        if (u.error)
            errs.push(`${label}(${u.name}): ${u.error}`)
    }
    report.points.forEach(u => push('point', u))
    report.clusterFrames.forEach(f => f.units.forEach(u => push(`cluster:${f.frameName}`, u)))
    report.links.forEach(u => push('link', u))
    report.pointMetas.forEach(u => push('pointMeta', u))
    report.clusterMetas.forEach(u => push('clusterMeta', u))
    return errs
}

/** 报告统计（console 输出用）：录制指令总数 */
export function labReportInstructionCount(report: LabStyleReport): number {
    let n = 0
    const addRec = (r?: StaInstruction[]) => { n += r?.length ?? 0 }
    const addSlots = (s?: LabSlotsRec) => {
        if (!s) return
        addRec(s.carpet); addRec(s.body); addRec(s.core); addRec(s.linkMark); addRec(s.top)
    }
    report.points.forEach(u => addRec(u.value))
    report.clusterFrames.forEach(f => f.units.forEach(u => addSlots(u.value)))
    report.links.forEach(u => addSlots(u.value))
    return n
}

/** 本地会话工厂：与 defaultSessionFactory 同一约定（工厂收到用户原始脚本，自行包 prelude/epilogue） */
export function localSessionFactory(code: string, onFatal: (msg: string) => void): StaStyleSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxStyleCode(code)
        const fn = new Function('register', 'call', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
            (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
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

function unitOfRec(name: string, u: unknown): LabUnit<StaInstruction[]> {
    if (isStaUnitError(u))
        return { name, error: `脚本抛错：${u.$unitError}` }
    const err = validateStaInstructions(u)
    if (err)
        return { name, error: `录制校验失败：${err}` }
    return { name, value: u as StaInstruction[] }
}

const slotNames = ['carpet', 'body', 'core', 'linkMark', 'top'] as const

function unitOfSlots(name: string, u: unknown): LabUnit<LabSlotsRec> {
    if (isStaUnitError(u))
        return { name, error: `脚本抛错：${u.$unitError}` }
    const slots = u as LabSlotsRec | undefined
    for (const s of slotNames) {
        //链接录制无 linkMark/top 槽
        if ((s === 'linkMark' || s === 'top') && slots?.[s] === undefined)
            continue
        const err = validateStaInstructions(slots?.[s])
        if (err)
            return { name, error: `${s} 槽校验失败：${err}` }
    }
    return { name, value: slots }
}

function unitOfMeta(name: string, u: unknown): LabUnit<StaMeta> {
    const err = validateStaMeta(u)
    if (err)
        return { name, error: `meta 校验失败：${err}` }
    return { name, value: (u ?? {}) as StaMeta }
}

/**
 * 跑一个样式脚本的全部 lab 场景。握手失败（脚本顶层错误/未注册 staStyle）时抛错
 * （lab 测试据此判定"脚本不可用"）；其余错误逐场景收集进报告。
 */
export async function runStyleLab(code: string): Promise<LabStyleReport> {
    await ensureOffscreenCanvasShim()
    let fatal: string | undefined
    const session = localSessionFactory(code, msg => { fatal = msg })
    const meta = await session.invoke('staStyleHost.styleMeta') as { id?: unknown, displayName?: unknown, params?: unknown }
    if (typeof meta?.id !== 'string' || !meta.id)
        throw new Error(fatal ?? '沙箱样式必须提供字符串 id（脚本未同步顶层调用 register("staStyle", …)？）')

    //参数声明（diy-style-params）：lab 拿不到用户配置，paramsList 一律用声明默认值
    //构造（每单元独立拷贝，防脚本改值串扰）；声明校验错误进报告（坏声明 = 测试红）
    const { decls, errors: paramErrors } = validateStyleParamDecls(meta.params)
    const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}
    const paramsListOf = <T>(arr: T[]) => arr.map(() => ({ ...defaultParams }))

    const ptInfos = staStyleSamplePointScenarios.map(s => s.info)
    const clInfos = staStyleSampleClusterScenarios.map(s => s.info)
    const lkInfos = staStyleSampleLinkScenarios.map(s => s.info)

    const ptRes = await session.invoke('staStyleHost.drawPoints', ptInfos, staStyleSampleFrames.normal, paramsListOf(ptInfos)) as unknown[]
    const points = staStyleSamplePointScenarios.map((s, i) => unitOfRec(s.name, ptRes?.[i]))

    const clusterFrames: LabClusterFrameResult[] = []
    for (const [frameName, frame] of Object.entries(staStyleSampleFrames)) {
        const res = await session.invoke('staStyleHost.drawClusters', clInfos, frame, paramsListOf(clInfos)) as unknown[]
        clusterFrames.push({
            frameName,
            units: staStyleSampleClusterScenarios.map((s, i) => unitOfSlots(s.name, res?.[i]))
        })
    }

    const lkRes = await session.invoke('staStyleHost.drawLinks', lkInfos, staStyleSampleFrames.normal, paramsListOf(lkInfos)) as unknown[]
    const links = staStyleSampleLinkScenarios.map((s, i) => unitOfSlots(s.name, lkRes?.[i]))

    //meta 批量调用失败在宿主为非致命（warn + 回 {}）；lab 视作错误上报
    const pointMetas = await invokeMetas(session, staStyleSamplePointScenarios.map(s => ({ name: s.name, info: s.info })), paramsListOf(staStyleSamplePointScenarios))
    const clusterMetas = await invokeMetas(session, staStyleSampleClusterScenarios.map(s => ({ name: s.name, info: s.info })), paramsListOf(staStyleSampleClusterScenarios))

    session.terminate()
    return {
        id: meta.id,
        displayName: typeof meta.displayName === 'string' ? meta.displayName : meta.id,
        paramErrors, points, clusterFrames, links, pointMetas, clusterMetas
    }
}

async function invokeMetas(
    session: StaStyleSessionLike,
    scenarios: { name: string, info: unknown }[],
    paramsList: StyleParamValues[]
): Promise<LabUnit<StaMeta>[]> {
    try {
        const res = await session.invoke('staStyleHost.styleMetas', scenarios.map(s => s.info), paramsList) as unknown[]
        if (!Array.isArray(res) || res.length !== scenarios.length)
            return scenarios.map(s => ({ name: s.name, error: 'styleMetas 返回结构非法' }))
        return scenarios.map((s, i) => unitOfMeta(s.name, res[i]))
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        return scenarios.map(s => ({ name: s.name, error: `styleMetas 调用失败：${msg}` }))
    }
}

// ===== 实战存档场景驱动（ai-authoring.md 3.2"实战数据渲染"）=====

export interface LabSceneUnit<T, R> {
    info: T
    value?: R
    error?: string
}

export interface LabSceneRecordings {
    points: LabSceneUnit<StaPointInfo, StaInstruction[]>[]
    clusters: LabSceneUnit<StaClusterInfo, LabSlotsRec>[]
    links: LabSceneUnit<StaLinkInfo, LabSlotsRec>[]
    /** 脚本声明的团+连线叠放次序（styleMeta 握手；非法值视为缺省），renderLabScenePng 按它回放 */
    clusterZOrder?: StaClusterZOrder
    /** 参数声明校验错误（diy-style-params：坏声明 = 测试红） */
    paramErrors: string[]
}

/** 实战场景录制的全部错误（带单元序号），空数组 = 通过 */
export function labSceneErrors(rec: LabSceneRecordings): string[] {
    const errs: string[] = rec.paramErrors.map(e => `参数声明: ${e}`)
    const push = (label: string, i: number, u: LabSceneUnit<unknown, unknown>) => {
        if (u.error)
            errs.push(`${label}#${i}: ${u.error}`)
    }
    rec.points.forEach((u, i) => push('point', i, u))
    rec.clusters.forEach((u, i) => push('cluster', i, u))
    rec.links.forEach((u, i) => push('link', i, u))
    return errs
}

/**
 * 用一个样式脚本驱动实战场景（真实存档收集的点/团/链接）。
 * 握手失败抛错；单单元抛错/校验失败逐单元收集（与 runStyleLab 同口径）。
 */
export async function runStyleOnScene(code: string, scene: StaStyleScene): Promise<LabSceneRecordings> {
    await ensureOffscreenCanvasShim()
    let fatal: string | undefined
    const session = localSessionFactory(code, msg => { fatal = msg })
    try {
        const meta = await session.invoke('staStyleHost.styleMeta') as { id?: unknown, clusterZOrder?: unknown, params?: unknown }
        if (typeof meta?.id !== 'string' || !meta.id)
            throw new Error(fatal ?? '沙箱样式必须提供字符串 id（脚本未同步顶层调用 register("staStyle", …)？）')
        const clusterZOrder: StaClusterZOrder | undefined =
            meta.clusterZOrder === 'over' || meta.clusterZOrder === 'under' ? meta.clusterZOrder : undefined
        //参数声明（diy-style-params）：lab 拿不到用户配置，paramsList 一律用声明默认值
        //构造（每单元独立拷贝，防脚本改值串扰）；声明校验错误进结果（坏声明 = 测试红）
        const { decls, errors: paramErrors } = validateStyleParamDecls(meta.params)
        const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}
        const ptRes = await session.invoke('staStyleHost.drawPoints',
            scene.points.map(u => u.info), scene.frame, scene.points.map(() => ({ ...defaultParams }))) as unknown[]
        const points = scene.points.map((u, i) => {
            const r = unitOfRec(`pt#${u.info.id}`, ptRes?.[i])
            return { info: u.info, value: r.value, error: r.error }
        })
        const clRes = await session.invoke('staStyleHost.drawClusters',
            scene.clusters.map(u => u.info), scene.frame, scene.clusters.map(() => ({ ...defaultParams }))) as unknown[]
        const clusters = scene.clusters.map((u, i) => {
            const r = unitOfSlots(`cl#${i}`, clRes?.[i])
            return { info: u.info, value: r.value, error: r.error }
        })
        const lkRes = await session.invoke('staStyleHost.drawLinks',
            scene.links.map(u => u.info), scene.frame, scene.links.map(() => ({ ...defaultParams }))) as unknown[]
        const links = scene.links.map((u, i) => {
            const r = unitOfSlots(`lk#${i}`, lkRes?.[i])
            return { info: u.info, value: r.value, error: r.error }
        })
        return { points, clusters, links, clusterZOrder, paramErrors }
    } finally {
        session.terminate()
    }
}
