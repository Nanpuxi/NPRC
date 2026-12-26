// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import avatarSaveRaw from './avatarPreview.save.json?raw'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { CvsBlock, CvsContext } from '../common/cvsContext'
import { replayStaInstructions } from './adapters'
import { collectStaStyleScene, StaStyleScene } from './sceneCollect'
import {
    CreateSandboxedStaStyleOptions, recordStaStyleSamples, StaStyleSampleRecordings
} from './sandboxHost'
import { StyleParamValues } from '../recordCanvas/params'

/**
 * 车站样式资源头像（docs/resources/StaStyle变为资源.md）：
 * 固定使用内置预览存档 avatarPreview.save.json（自 staStyleLab/preview.save.json 复制固化）
 * 整帧渲染为正方形缩略图——编辑弹窗预览、上传缩略图、画廊页"资源头像"模式与
 * node lab（@avatar.png）共用同一场景与回放路径，各处所见一致。
 * 场景收集在临时 pinia 中同步完成并恢复原 pinia，不占用宿主的全局 store
 * （编辑器内打开编辑弹窗时不会动到正在编辑的存档）。
 */

/** 资源头像边长（正方形，作为 UserFile 缩略图） */
export const staStyleAvatarSize = 256

/**
 * 保存/恢复全局 activePinia：头像场景缓存在模块级（sceneCache），其惰性 getter
 * （tangent/nameNormal）与 paint resolver 闭包捕获收集时的临时 pinia store；
 * pinia 中 store 的 action/getter 被调用时会把全局 activePinia 重绑到该 store
 * 所属 pinia——每次头像渲染（编辑弹窗预览/上传缩略图）都会经此把全局 activePinia
 * 污染为临时 pinia，之后组件外的 useXxxStore()（如上传守卫）会拿到错误 pinia 上的
 * 新 store 实例（曾致覆盖确认弹窗永不渲染、上传悬挂）。故入口级保存/恢复。
 */
function withPreservedActivePinia<T>(fn: () => T): T {
    const prev = getActivePinia()
    try {
        return fn()
    } finally {
        if (prev && getActivePinia() !== prev)
            setActivePinia(prev)
    }
}

let sceneCache: StaStyleScene | undefined
/**
 * 头像场景：固定存档收集的全图点/团/链接 + 逐单元 paint resolver + 线路底衬。
 * 收集全程同步（normalizeSave → readConfigFromSave → ensureLinesOrdered → collect），
 * resolver 为纯数据闭包、tangent/nameNormal 惰性 getter 闭包捕获收集时的 store
 * 实例（changelog 2026-10-28），脱离收集时的 pinia 仍可用；结果模块级缓存。
 */
export function getStaStyleAvatarScene(): StaStyleScene {
    if (sceneCache)
        return sceneCache
    return withPreservedActivePinia(() => {
        setActivePinia(createPinia())
        const saveStore = useSaveStore()
        saveStore.save = normalizeSave(JSON.parse(avatarSaveRaw))
        useConfigStore().readConfigFromSave()
        saveStore.ensureLinesOrdered()
        const scene = collectStaStyleScene()
        if (!scene)
            throw new Error('资源头像存档场景收集失败')
        sceneCache = scene
        return scene
    })
}

/**
 * 录制头像场景（canvas 无关，浏览器/node 通用；node 经 options.sessionFactory
 * 注入本地会话）。握手/结构/校验失败抛错（头像渲染失败 = 脚本不可用）；
 * 单单元抛错/defer 已按宿主语义替换为 default 录制。
 */
export async function recordStaStyleAvatar(code: string, options?: CreateSandboxedStaStyleOptions,
    paramsOverride?: StyleParamValues)
    : Promise<{ scene: StaStyleScene, rec: StaStyleSampleRecordings }> {
    return withPreservedActivePinia(async () => {
        const scene = getStaStyleAvatarScene()
        //录制时签名求值会触达场景缓存的惰性 getter（捕获临时 pinia store）
        const rec = await recordStaStyleSamples(code,
            scene.points.map(u => u.info), scene.clusters.map(u => u.info), scene.frame,
            options, scene.links.map(u => u.info), paramsOverride)
        return { scene, rec }
    })
}

const slotNames = ['carpet', 'body', 'core'] as const

/**
 * 把头像录制回放到正方形 ctx：contain 适配整幅存档（bg 填充 + 线路简化底衬），
 * 点/团/链接按 renderMainCvs 层序在真实坐标回放（与 renderLabScenePng 同层序，
 * 含样式声明的 clusterZOrder：'under' 时团/链槽位垫在线路底衬与点之下）。
 */
export function replayStaStyleAvatar(scene: StaStyleScene, rec: StaStyleSampleRecordings,
    ctx2d: CanvasRenderingContext2D, size = staStyleAvatarSize) {
    const scale = Math.min(size / scene.cvsWidth, size / scene.cvsHeight)
    const ox = (size - scene.cvsWidth * scale) / 2
    const oy = (size - scene.cvsHeight * scale) / 2
    ctx2d.fillStyle = scene.palette.bg
    ctx2d.fillRect(0, 0, size, size)
    const cvs = new CvsContext(new CvsBlock(scale, -ox, -oy, ctx2d))
    const drawLineUnderlay = () => {
        //线路底衬：仅作空间参考（简化画法：折线 + 实际色）
        ctx2d.lineJoin = 'round'
        ctx2d.lineCap = 'round'
        for (const l of scene.lines) {
            if (l.coords.length === 0)
                continue
            ctx2d.strokeStyle = l.color
            ctx2d.lineWidth = Math.max(1, l.width * scale)
            ctx2d.beginPath()
            ctx2d.moveTo(l.coords[0][0] * scale + ox, l.coords[0][1] * scale + oy)
            for (let i = 1; i < l.coords.length; i++)
                ctx2d.lineTo(l.coords[i][0] * scale + ox, l.coords[i][1] * scale + oy)
            ctx2d.stroke()
        }
    }
    const drawPoints = () => {
        rec.points.forEach((r, i) => replayStaInstructions(r, cvs, scene.points[i].resolve))
    }
    const drawClustersAndLinks = () => {
        for (let slot = 0; slot < 3; slot++) {
            rec.clusters.forEach((r, i) => replayStaInstructions(r[slotNames[slot]], cvs, scene.clusters[i].resolve))
            rec.links.forEach((r, i) => replayStaInstructions(r[slotNames[slot]], cvs, scene.links[i].resolve))
            if (slot === 2)
                rec.clusters.forEach((r, i) => replayStaInstructions(r.linkMark, cvs, scene.clusters[i].resolve))
        }
        //top 顶层标记槽（2026-10-31 四层协议）：在链接 core 之后回放
        rec.clusters.forEach((r, i) => replayStaInstructions(r.top, cvs, scene.clusters[i].resolve))
    }
    if (rec.clusterZOrder === 'under') {
        drawClustersAndLinks()
        drawLineUnderlay()
        drawPoints()
    } else {
        drawLineUnderlay()
        drawPoints()
        drawClustersAndLinks()
    }
}

/** 录制并回放头像到给定画布（尺寸重置为正方形；编辑弹窗预览/画廊页用；
 *  paramsOverride 仅供画廊页参数面板预览，编辑弹窗/上传缩略图不传 = 默认参数） */
export async function drawStaStyleAvatar(code: string, canvas: HTMLCanvasElement,
    options?: CreateSandboxedStaStyleOptions, paramsOverride?: StyleParamValues): Promise<void> {
    await withPreservedActivePinia(async () => {
        canvas.width = staStyleAvatarSize
        canvas.height = staStyleAvatarSize
        const ctx2d = canvas.getContext('2d')
        if (!ctx2d)
            throw new Error('头像画布上下文不可用')
        const { scene, rec } = await recordStaStyleAvatar(code, options, paramsOverride)
        //回放时逐单元 paint resolver 求值（捕获临时 pinia store）
        replayStaStyleAvatar(scene, rec, ctx2d)
    })
}

/**
 * 静态渲染资源头像为正方形 webp Blob（上传缩略图用）。
 * 场景/缩放全部固定（内置预览存档），保证同一脚本产出相同文件。
 * 脚本不可用（握手/invoke/校验失败）时抛错——头像渲染失败即脚本不可用。
 */
export async function renderStaStyleAvatarBlob(code: string): Promise<Blob | null> {
    const cvs = document.createElement('canvas')
    await drawStaStyleAvatar(code, cvs)
    return new Promise(resolve => cvs.toBlob(b => resolve(b), 'image/webp'))
}
