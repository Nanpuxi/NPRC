// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { LineType, TextTag } from 'aarc-core/models/save'
import { CvsBlock, CvsContext } from '../common/cvsContext'
import { RecCanvasExecutor, replayRecInstructions } from '../recordCanvas/adapters'
import { isRecDeferRecording, isRecNoneRecording, RecInstruction } from '../recordCanvas/types'
import { getTagPalette } from './collect'
import { defaultTagStyle } from './defaultTagStyle'
import { createTagPaintResolver, resolveTagPaint } from './paintResolver'
import { runWithTagStyleSampleStores, tagStyleSampleLineColors } from './samples'
import { CreateSandboxedTagStyleOptions, recordTagStyleSamples } from './sandboxHost'
import { StyleParamValues } from '../recordCanvas/params'
import { TagInfo, TagPaint, TagRenderFrameContext } from './types'

/**
 * 文本标签样式资源头像（docs/diy-tag-style/README.md §6 批次 D）：
 * 固定样例场景——单条 forLine 线路标签（text 1号线 / textS Line 1 / forId 1，
 * 锚点居中）渲染在正方形画面正中心，作为上传缩略图与编辑弹窗预览——
 * 两处共用同一场景与回放路径，各处所见一致。
 * palette 取自临时 pinia 的默认 config，forLine 颜色引用解析与 defer 兜底
 * 依赖样例宿主环境（samples.ts 的合成存档，线路 1 普通蓝），均不占用宿主的
 * 全局 store（编辑器内打开编辑弹窗时不会动到正在编辑的存档）。
 *
 * 回放语义与宿主运行时一致：内容录制逐帧解析颜色引用回放；
 * defer（委托 default / 单单元抛错归一）用执行适配器当帧画 default
 * （defaultTagStyle 依赖 raw 逃生门，无法离线录制）；
 * none（显式隐藏）跳过不画。
 */

/** 资源头像边长（正方形，作为 UserFile 缩略图） */
export const tagStyleAvatarSize = 256

/** 样例场景的逻辑边长（正方形，与头像 1:1：录制坐标即逻辑坐标，回放无需缩放） */
const sceneSize = tagStyleAvatarSize

/** 固定样例标签：单条 forLine 线路标签，pos 在场景正中心（默认锚点居中 = 整体居中） */
const sampleTags: TextTag[] = [
    { id: 1, pos: [sceneSize/2, sceneSize/2], text: '1号线', textS: 'Line 1', forId: 1 }
]

function sampleInfos(): TagInfo[] {
    return sampleTags.map(t => ({
        tag: { ...t, pos: [...t.pos] as [number, number] }, active: false,
        //forLine 上下文与样例宿主合成存档（samples.ts）的线路 1 一致：颜色引用
        //逐帧解析结果与烘焙值相同
        forLine: t.forId ? {
            lineId: t.forId, lineType: LineType.common,
            color: tagStyleSampleLineColors[1], downplayed: false,
            name: '1号线', nameSub: 'Line 1'
        } : undefined
    }))
}

/** 头像样例标签（lab 校验用；每次返回新拷贝） */
export function getTagStyleAvatarSampleInfos(): TagInfo[] {
    return sampleInfos()
}

/**
 * 录制头像样例场景（canvas 无关，浏览器/node 通用；node 经 options.sessionFactory
 * 注入本地会话）。palette 取自临时 pinia 默认 config；握手/结构/校验失败抛错
 * （头像渲染失败 = 脚本不可用）。
 */
export async function recordTagStyleAvatar(code: string, options?: CreateSandboxedTagStyleOptions,
    paramsOverride?: StyleParamValues)
    : Promise<{ recs: RecInstruction<TagPaint>[][], frame: TagRenderFrameContext }> {
    const prev = getActivePinia()
    setActivePinia(createPinia())
    try {
        const frame: TagRenderFrameContext = { exporting: false, palette: getTagPalette() }
        const recs = await recordTagStyleSamples(code, sampleInfos(), frame, options, paramsOverride)
        return { recs, frame }
    } finally {
        if (prev)
            setActivePinia(prev)
    }
}

/** 录制并回放头像到给定画布（尺寸重置为正方形；编辑弹窗预览用；
 *  paramsOverride 仅供画廊页参数面板预览，编辑弹窗/上传缩略图不传 = 默认参数） */
export async function drawTagStyleAvatar(code: string, canvas: HTMLCanvasElement,
    options?: CreateSandboxedTagStyleOptions, paramsOverride?: StyleParamValues): Promise<void> {
    canvas.width = tagStyleAvatarSize
    canvas.height = tagStyleAvatarSize
    const ctx2d = canvas.getContext('2d')
    if (!ctx2d)
        throw new Error('头像画布上下文不可用')
    const { recs, frame } = await recordTagStyleAvatar(code, options, paramsOverride)
    //回放需要 pinia：paint 解析器逐帧读线路色、defer 兜底画 default
    //（default 样式读 config/save/rect store）——样例宿主环境（合成存档含线路 1）
    runWithTagStyleSampleStores(() => replayTagStyleAvatar(recs, frame, ctx2d))
}

/** 把录制回放到正方形 ctx：场景与头像同尺寸 1:1（bg 填充 + 逐标签回放） */
export function replayTagStyleAvatar(recs: RecInstruction<TagPaint>[][], frame: TagRenderFrameContext,
    ctx2d: CanvasRenderingContext2D, size = tagStyleAvatarSize) {
    const scale = size / sceneSize
    ctx2d.fillStyle = frame.palette.bgColor
    ctx2d.fillRect(0, 0, size, size)
    const cvs = new CvsContext(new CvsBlock(scale, 0, 0, ctx2d))
    const resolver = createTagPaintResolver(frame.palette)
    const infos = sampleInfos()
    recs.forEach((rec, i) => {
        const info = infos[i]
        if (!info || isRecNoneRecording(rec))
            return
        if (isRecDeferRecording(rec)) {
            //委托 default：defaultTagStyle 无法离线录制（raw 逃生门），当帧真实执行
            const executor = new RecCanvasExecutor(cvs, resolveTagPaint)
            defaultTagStyle.drawTag(info, executor, frame)
            return
        }
        replayRecInstructions(rec, cvs, resolver)
    })
}

/**
 * 静态渲染资源头像为正方形 webp Blob（上传缩略图用）。
 * 场景/缩放全部固定，保证同一脚本产出相同文件。
 * 脚本不可用（握手/invoke/校验失败）时抛错——头像渲染失败即脚本不可用。
 */
export async function renderTagStyleAvatarBlob(code: string): Promise<Blob | null> {
    const cvs = document.createElement('canvas')
    await drawTagStyleAvatar(code, cvs)
    return new Promise(resolve => cvs.toBlob(b => resolve(b), 'image/webp'))
}
