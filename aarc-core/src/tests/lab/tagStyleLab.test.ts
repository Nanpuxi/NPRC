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
    runTagStyleLab, labReportErrors, labReportInstructionCount,
    runTagStyleOnScene, labSceneErrors
} from './tagStyleLabDriver'
import { renderTagLabGalleryPng, renderTagLabAvatarPng, renderTagLabScenePng } from './tagStyleLabPng'
import { ensureDomStub } from '../helpers/domStub'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { collectTagInfo, getTagPalette } from 'aarc-core/models/cvs/tagStyle/collect'
import { getTagStyleAvatarSampleInfos } from 'aarc-core/models/cvs/tagStyle/avatar'
import { TagRenderFrameContext } from 'aarc-core/models/cvs/tagStyle/types'

/**
 * 文字标签样式 lab（docs/diy-tag-style/authoring/agent-brief.md）：
 * 对 TAGSTYLE_LAB_DIR 指向的样式目录（styles/*.json，每文件一个完整条目
 * { name, description?, code, ...元数据 }，与 TagStyleResource 同构）逐样式跑
 * 共享样例库的全场景（标签×2帧/meta），真实 prelude/epilogue + 真实校验器。
 * 未设置 TAGSTYLE_LAB_DIR 时整个 describe 跳过（不进常规测试运行）。
 * 设置 TAGSTYLE_LAB_PNG=1 时额外把每样式渲染为画廊 PNG（<labDir>/gallery/<name>.png），
 * 供 agent 读图自证 / 人类目检。
 * 用法（package script）：pnpm --filter aarc-core lab:tag-style（:png 出图）
 *
 * 资源头像：每样式必跑——以固定样例标签集（tagStyle/avatar.ts，与浏览器编辑弹窗
 * 预览/上传缩略图同一场景）逐样式校验，png 开启时出 <name>@avatar.png。
 *
 * 实战存档渲染：<labDir>/preview.save.json 存在时，追加"实战存档"用例——
 * 以真实存档收集全部文本标签（collectTagInfo），逐样式驱动并整幅回放为
 * <name>@real.png（只画标签层；单元错误处有红色 ERR 标记）。存档勿过大：
 * 本用途是关注局部效果，大存档拖慢全部样式的渲染。
 */

interface LabStyleEntry {
    file: string
    name: string
    code: string
    /** 条目加载失败信息（JSON 损坏/缺 code/styles 目录缺失等）；存在时各用例直接失败 */
    loadError?: string
}

const labDir = process.env.TAGSTYLE_LAB_DIR
    ? path.resolve(process.env.TAGSTYLE_LAB_DIR)
    : undefined
const pngDir = labDir && process.env.TAGSTYLE_LAB_PNG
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

/** 实战存档场景（整 describe 共享一份；pinia 全新，收集后保持激活供 PNG 回放的线路解析） */
let realSceneCache: { infos: ReturnType<typeof collectTagInfo>[], frame: TagRenderFrameContext, cvsSize: [number, number] } | undefined
function getRealScene() {
    if (realSceneCache)
        return realSceneCache
    ensureDomStub()
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = normalizeSave(JSON.parse(fs.readFileSync(previewSavePath!, 'utf8')))
    useConfigStore().readConfigFromSave()
    saveStore.ensureLinesOrdered()
    const save = saveStore.save!
    const infos = (save.textTags ?? []).map(t => collectTagInfo(t, false))
    const frame: TagRenderFrameContext = { exporting: false, palette: getTagPalette() }
    realSceneCache = { infos, frame, cvsSize: [save.cvsSize[0], save.cvsSize[1]] }
    return realSceneCache
}

describe.skipIf(!labDir)('文字标签样式 lab 资源头像（固定样例标签集）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」资源头像录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            ensureDomStub()
            createTestPinia()
            const frame: TagRenderFrameContext = { exporting: false, palette: getTagPalette() }
            const recs = await runTagStyleOnScene(entry.code, getTagStyleAvatarSampleInfos(), frame)
            const errs = labSceneErrors(recs)
            console.log(`[lab] ${entry.name} 资源头像：标签 ${recs.units.length}，错误 ${errs.length} 处`)
            if (pngDir)
                await renderTagLabAvatarPng(entry.code,
                    path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}@avatar.png`))
            expect(errs).toEqual([])
        })
    }
})

describe.skipIf(!labDir)('文字标签样式 lab（TAGSTYLE_LAB_DIR 驱动）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」通过全场景录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const report = await runTagStyleLab(entry.code)
            console.log(`[lab] ${entry.name}（${report.displayName}#${report.id}）：指令共 ${labReportInstructionCount(report)} 条`)
            if (pngDir)
                await renderTagLabGalleryPng(report, path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}.png`))
            expect(labReportErrors(report)).toEqual([])
        })
    }
})

describe.skipIf(!labDir || !hasPreviewSave)('文字标签样式 lab 实战存档渲染（preview.save.json）', () => {
    for (const entry of styleEntries) {
        it(`样式「${entry.name}」实战存档录制与校验`, async () => {
            if (entry.loadError)
                throw new Error(entry.loadError)
            const scene = getRealScene()
            const recs = await runTagStyleOnScene(entry.code, scene.infos, scene.frame)
            const errs = labSceneErrors(recs)
            console.log(`[lab] ${entry.name} 实战存档：标签 ${recs.units.length}，错误 ${errs.length} 处`)
            if (pngDir)
                await renderTagLabScenePng(`${entry.name} @real`, recs.units, scene.frame, scene.cvsSize,
                    path.join(pngDir, `${entry.name.replace(/[\\/]/g, '_')}@real.png`))
            expect(errs).toEqual([])
        })
    }
})
