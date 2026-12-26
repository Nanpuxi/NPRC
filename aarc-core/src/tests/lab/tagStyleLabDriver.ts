// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { registerLabCjkFont } from './labCjkFont'
import {
    buildSandboxTagStyleCode, TagStyleSessionLike
} from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { isRecUnitError, RecInstruction } from 'aarc-core/models/cvs/recordCanvas/types'
import { setRecImageLoader } from 'aarc-core/models/cvs/recordCanvas/imgCache'
import {
    TagInfo, TagMeta, TagPaint, TagRenderFrameContext
} from 'aarc-core/models/cvs/tagStyle/types'
import { validateTagInstructions, validateTagMeta } from 'aarc-core/models/cvs/tagStyle/validate'
import {
    resolveStyleParams, validateStyleParamDecls, StyleParamValues
} from 'aarc-core/models/cvs/recordCanvas/params'
import {
    tagStyleSampleFrames, tagStyleSampleScenarios
} from 'aarc-core/models/cvs/tagStyle/samples'

/**
 * 文字标签样式 lab 驱动（docs/diy-tag-style/authoring/agent-brief.md）：
 * 用与 tagStyleSandbox.test.ts 相同的本地 eval 会话（真实 prelude/epilogue），
 * 驱动共享样例库的全部标签场景 × 帧（normal/exporting），逐场景收集执行/校验
 * 错误（不 fail-fast），供 tagStyleLab.test.ts 断言与 tagStyleLabPng.ts 出图。
 * 样例均为纯数据（非响应式），直接传给批量入口（宿主 strip 是为剥离响应式代理）。
 */

/**
 * 注册 lab 用 CJK 字体的共享实现见 ./labCjkFont（sta/tag 两个 lab 共用一份
 * 候选列表，避免漂移）；本 driver 的 shim 与两个 PNG 渲染器均直接引用之。
 */

/**
 * node 环境无 OffscreenCanvas：样式脚本可自建测量画布（如 measureText 实测文本框），
 * lab 用 @napi-rs/canvas 垫一个最小 OffscreenCanvas（仅 getContext('2d')），并注册
 * CJK 字体使中文文本的 measureText 得到真实宽度（字体注册必须在录制前完成）。
 * 幂等；安装失败不阻断——脚本如未做兜底会报错进报告。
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
        setRecImageLoader((dataUrl) => {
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

export interface LabTagFrameResult {
    frameName: string
    units: LabUnit<RecInstruction<TagPaint>[]>[]
}

export interface LabTagStyleReport {
    id: string
    displayName: string
    /** 参数声明校验错误（2026-11，diy-style-params：坏声明 = 测试红，创作期即可发现） */
    paramErrors: string[]
    /** 按帧场景分别跑（normal/exporting） */
    frames: LabTagFrameResult[]
    metas: LabUnit<TagMeta>[]
}

/** 报告中的全部错误（带场景标签），空数组 = 通过 */
export function labReportErrors(report: LabTagStyleReport): string[] {
    const errs: string[] = report.paramErrors.map(e => `参数声明: ${e}`)
    report.frames.forEach(f => f.units.forEach(u => {
        if (u.error)
            errs.push(`tag:${f.frameName}(${u.name}): ${u.error}`)
    }))
    report.metas.forEach(u => {
        if (u.error)
            errs.push(`meta(${u.name}): ${u.error}`)
    })
    return errs
}

/** 报告统计（console 输出用）：录制指令总数 */
export function labReportInstructionCount(report: LabTagStyleReport): number {
    let n = 0
    report.frames.forEach(f => f.units.forEach(u => { n += u.value?.length ?? 0 }))
    return n
}

/** 本地会话工厂：与 defaultSessionFactory 同一约定（工厂收到用户原始脚本，自行包 prelude/epilogue） */
export function localSessionFactory(code: string, onFatal: (msg: string) => void): TagStyleSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxTagStyleCode(code)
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

function unitOfRec(name: string, u: unknown): LabUnit<RecInstruction<TagPaint>[]> {
    if (isRecUnitError(u))
        return { name, error: `脚本抛错：${u.$unitError}` }
    const err = validateTagInstructions(u)
    if (err)
        return { name, error: `录制校验失败：${err}` }
    return { name, value: u as RecInstruction<TagPaint>[] }
}

function unitOfMeta(name: string, u: unknown): LabUnit<TagMeta> {
    const err = validateTagMeta(u)
    if (err)
        return { name, error: `meta 校验失败：${err}` }
    return { name, value: (u ?? {}) as TagMeta }
}

/**
 * 跑一个样式脚本的全部 lab 场景。握手失败（脚本顶层错误/未注册 tagStyle）时抛错
 * （lab 测试据此判定"脚本不可用"）；其余错误逐场景收集进报告。
 */
export async function runTagStyleLab(code: string): Promise<LabTagStyleReport> {
    await ensureOffscreenCanvasShim()
    let fatal: string | undefined
    const session = localSessionFactory(code, msg => { fatal = msg })
    try {
        const meta = await session.invoke('tagStyleHost.styleMeta') as { id?: unknown, displayName?: unknown, params?: unknown }
        if (typeof meta?.id !== 'string' || !meta.id)
            throw new Error(fatal ?? '沙箱样式必须提供字符串 id（脚本未同步顶层调用 register("tagStyle", …)？）')

        //参数声明（diy-style-params）：lab 拿不到用户配置，paramsList 一律用声明默认值
        //构造（每单元独立拷贝，防脚本改值串扰）；声明校验错误进报告（坏声明 = 测试红）
        const { decls, errors: paramErrors } = validateStyleParamDecls(meta.params)
        const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}

        const infos = tagStyleSampleScenarios.map(s => s.info)
        const frames: LabTagFrameResult[] = []
        for (const [frameName, frame] of Object.entries(tagStyleSampleFrames)) {
            const res = await session.invoke('tagStyleHost.drawTags', infos, frame, infos.map(() => ({ ...defaultParams }))) as unknown[]
            frames.push({
                frameName,
                units: tagStyleSampleScenarios.map((s, i) => unitOfRec(s.name, res?.[i]))
            })
        }

        //meta 批量调用失败在宿主为非致命（warn + 回 {}）；lab 视作错误上报
        let metas: LabUnit<TagMeta>[]
        try {
            const res = await session.invoke('tagStyleHost.styleMetas', infos, infos.map(() => ({ ...defaultParams }))) as unknown[]
            if (!Array.isArray(res) || res.length !== infos.length)
                metas = tagStyleSampleScenarios.map(s => ({ name: s.name, error: 'styleMetas 返回结构非法' }))
            else
                metas = tagStyleSampleScenarios.map((s, i) => unitOfMeta(s.name, res[i]))
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e)
            metas = tagStyleSampleScenarios.map(s => ({ name: s.name, error: `styleMetas 调用失败：${msg}` }))
        }

        return {
            id: meta.id,
            displayName: typeof meta.displayName === 'string' ? meta.displayName : meta.id,
            paramErrors, frames, metas
        }
    } finally {
        session.terminate()
    }
}

// ===== 实战存档场景驱动（tagStyleLab/preview.save.json）=====

export interface LabSceneUnit<T, R> {
    info: T
    value?: R
    error?: string
}

/** 实战场景录制结果（diy-style-params：含参数声明校验错误，坏声明 = 测试红） */
export interface LabTagSceneRecordings {
    units: LabSceneUnit<TagInfo, RecInstruction<TagPaint>[]>[]
    paramErrors: string[]
}

/** 实战场景录制的全部错误（带单元序号），空数组 = 通过 */
export function labSceneErrors(rec: LabTagSceneRecordings): string[] {
    const errs: string[] = rec.paramErrors.map(e => `参数声明: ${e}`)
    rec.units.forEach((u, i) => {
        if (u.error)
            errs.push(`tag#${i}(${u.info.tag.id}): ${u.error}`)
    })
    return errs
}

/**
 * 用一个样式脚本驱动实战场景（真实存档收集的 TagInfo）。
 * 握手失败抛错；单单元抛错/校验失败逐单元收集（与 runTagStyleLab 同口径）。
 */
export async function runTagStyleOnScene(code: string, infos: TagInfo[],
    frame: TagRenderFrameContext): Promise<LabTagSceneRecordings> {
    await ensureOffscreenCanvasShim()
    let fatal: string | undefined
    const session = localSessionFactory(code, msg => { fatal = msg })
    try {
        const meta = await session.invoke('tagStyleHost.styleMeta') as { id?: unknown, params?: unknown }
        if (typeof meta?.id !== 'string' || !meta.id)
            throw new Error(fatal ?? '沙箱样式必须提供字符串 id（脚本未同步顶层调用 register("tagStyle", …)？）')
        //参数声明：同 runTagStyleLab——paramsList 用声明默认值构造，校验错误进结果
        const { decls, errors: paramErrors } = validateStyleParamDecls(meta.params)
        const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}
        const res = await session.invoke('tagStyleHost.drawTags', infos, frame, infos.map(() => ({ ...defaultParams }))) as unknown[]
        const units = infos.map((info, i) => {
            const r = unitOfRec(`tag#${i}`, res?.[i])
            return { info, value: r.value, error: r.error }
        })
        return { units, paramErrors }
    } finally {
        session.terminate()
    }
}
