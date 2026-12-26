// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
    runStyleLab, labReportErrors, labReportInstructionCount,
    runStyleOnScene, labSceneErrors
} from './staStyleLabDriver'
import { renderLabGalleryPng, renderLabScenePng, renderLabAvatarPng } from './labGalleryPng'
import { ensureDomStub } from '../helpers/domStub'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { collectStaStyleScene, StaStyleScene } from 'aarc-core/models/cvs/staStyle/sceneCollect'
import { getStaStyleAvatarScene } from 'aarc-core/models/cvs/staStyle/avatar'

/**
 * 车站样式 lab（docs/diy-sta-style/ai-authoring.md 3.1）：
 * 对 STASTYLE_LAB_DIR 指向的样式目录（styles/*.json，每文件一个完整条目
 * { name, description?, code, ...元数据 }，与 StaStyleResource 同构）逐样式跑
 * 共享样例库的全场景（点/团×3帧/链接/meta），真实 prelude/epilogue + 真实校验器。
 * 未设置 STASTYLE_LAB_DIR 时整个 describe 跳过（不进常规测试运行）。
 * 设置 STASTYLE_LAB_PNG=1 时额外把每样式渲染为画廊 PNG（<labDir>/gallery/<name>.png），
 * 供 agent 读图自证 / 人类目检。
 * 用法（package script）：pnpm --filter aarc-core lab:sta-style（:png 出图）
 *
 * 资源头像：每样式必跑——以内置预览存档（models/cvs/staStyle/avatarPreview.save.json，
 * 与浏览器编辑弹窗预览/上传缩略图同一场景）收集场景并逐样式校验，png 开启时出
 * <name>@avatar.png。
 *
 * 实战存档渲染（3.2）：<labDir>/preview.save.json 存在时，追加"实战存档"用例——
 * 以真实存档收集全图点/团/链接（collectStaStyleScene），逐样式驱动并整幅回放为
 * <name>@real.png。存档勿过大：本用途是关注局部效果，大存档拖慢全部样式的渲染。
 */

interface LabStyleEntry {
    file: string
    name: string
    code: string
    /** 条目加载失败信息（JSON 损坏/缺 code/styles 目录缺失等）；存在时各用例直接失败 */
    loadError?: string
}

const labDir = process.env.STASTYLE_LAB_DIR
    ? path.resolve(process.env.STASTYLE_LAB_DIR)
    : undefined
const pngDir = labDir && process.env.STASTYLE_LAB_PNG
    ? path.join(labDir, 'gallery')
    : undefined
const previewSavePath = labDir ? path.join(labDir, 'preview.save.json') : undefined
const hasPreviewSave = !!previewSavePath && fs.existsSync(previewSavePath)

function loadStyles(): LabStyleEntry[] {
    if (!labDir)
        return []
    const stylesDir = path.join(labDir, 'styles')
    let files: string[]
    try {
        files = fs.readdirSync(stylesDir)
    } catch (e) {
        return [{ file: stylesDir, name: stylesDir, code: '',
            loadError: `样式目录不可读：${e instanceof Error ? e.message : String(e)}` }]
    }
    return files
        .filter(f => f.endsWith('.json'))
        .sort()
        .map(f => {
            const fallbackName = f.replace(/\.json$/, '')
            try {
                const parsed = JSON.parse(fs.readFileSync(path.join(stylesDir, f), 'utf8'))
                if (!parsed || typeof parsed.code !== 'string')
                    throw new Error('样式文件缺少 code 字段（应为 { name?, code, ... } JSON）')
                return {
                    file: f,
                    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : fallbackName,
                    code: parsed.code
                }
            } catch (e) {
                //单文件损坏不拖垮整个 lab：转为独立失败用例，其余样式照常跑
                return { file: f, name: fallbackName, code: '',
                    loadError: `样式文件加载失败：${e instanceof Error ? e.message : String(e)}` }
            }
        })
}
const styleEntries = loadStyles()

/** 实战场景（整 describe 共享一份；pinia 全新，无需 resetDerivedStores） */
let realSceneCache: StaStyleScene | undefined
function getRealScene(): StaStyleScene {
    if (realSceneCache)
        return realSceneCache
    ensureDomStub()
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = normalizeSave(JSON.parse(fs.readFileSync(previewSavePath!, 'utf8')))
    useConfigStore().readConfigFromSave()
    saveStore.ensureLinesOrdered()
    const scene = collectStaStyleScene()
    if (!scene)
        throw new Error('实战存档场景收集失败（preview.save.json 不是有效存档？）')
    realSceneCache = scene
    return scene
}

describe.skipIf(!labDir)('车站样式 lab 资源头像（内置预览存档 avatarPreview.save.json）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」资源头像录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            ensureDomStub()
            const code = entry.code
            const scene = getStaStyleAvatarScene()
            const rec = await runStyleOnScene(code, scene)
            const errs = labSceneErrors(rec)
            console.log(`[lab] ${entry.name} 资源头像：点 ${rec.points.length} / 团 ${rec.clusters.length} / 链接 ${rec.links.length}，错误 ${errs.length} 处`)
            if (pngDir)
                await renderLabAvatarPng(code,
                    path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}@avatar.png`))
            expect(errs).toEqual([])
        })
    }
})

describe.skipIf(!labDir)('车站样式 lab（STASTYLE_LAB_DIR 驱动）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」通过全场景录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const code = entry.code
            const report = await runStyleLab(code)
            console.log(`[lab] ${entry.name}（${report.displayName}#${report.id}）：指令共 ${labReportInstructionCount(report)} 条`)
            if (pngDir)
                await renderLabGalleryPng(report, path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}.png`))
            expect(labReportErrors(report)).toEqual([])
        })
    }
})

describe.skipIf(!labDir || !hasPreviewSave)('车站样式 lab 实战存档渲染（preview.save.json）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」实战存档录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const code = entry.code
            const scene = getRealScene()
            const rec = await runStyleOnScene(code, scene)
            const errs = labSceneErrors(rec)
            console.log(`[lab] ${entry.name} 实战存档：点 ${rec.points.length} / 团 ${rec.clusters.length} / 链接 ${rec.links.length}，错误 ${errs.length} 处`)
            if (pngDir)
                await renderLabScenePng(`${entry.name} @real`, scene, rec,
                    path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}@real.png`))
            expect(errs).toEqual([])
        })
    }
})
