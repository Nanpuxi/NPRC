// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'
import * as path from 'node:path'
import { ensureDomStub } from '../helpers/domStub'
import { createTestPinia } from '../helpers/piniaTestHelper'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { registerLabCjkFont } from './labCjkFont'
import {
    ViewRectInRatio, PerfFrame, fullViewRect, defaultPerfFrame,
    blockGeometry, applyViewEnv,
} from './perfLabDriver'

/**
 * PERF_LAB_PNG=1 时的末帧落盘（perfLab.test.ts 调用）：
 * 与 perfLabDriver 同一渲染口径（ctx 注入 + suppress + 同一视口几何），
 * 额外铺背景色并把最后一帧编码为 PNG——背景铺底是因为驱动/导出之外的裸渲染
 * 不刷背景，不出图则透明底无法人类目检。@napi-rs/canvas 为 lab 专用
 * devDependency，动态 import。
 */
export async function renderLastFramePng(savePath: string, outPath: string,
    opts?: { view?: ViewRectInRatio, frame?: PerfFrame }): Promise<void> {
    ensureDomStub()
    await registerLabCjkFont()
    const { createCanvas } = await import('@napi-rs/canvas')
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = normalizeSave(JSON.parse(fs.readFileSync(savePath, 'utf8')))
    const configStore = useConfigStore()
    configStore.readConfigFromSave()
    saveStore.ensureLinesOrdered()
    //与 perfLabDriver 同口径：无 block 时线路剔除会把全部线判为视野外省略
    const frame = opts?.frame ?? defaultPerfFrame
    const view = opts?.view ?? fullViewRect()
    const { useEditorLocalConfigStore } = await import('aarc-core/app/localConfig/editorLocalConfig')
    const resolutionRatio = useEditorLocalConfigStore().cvsRenderResolutionRatio || 1
    const geo = blockGeometry(saveStore.cvsWidth, saveStore.cvsHeight, view, frame, resolutionRatio)
    applyViewEnv(view, frame, geo)
    const canvas = createCanvas(geo.canvasWidth, geo.canvasHeight)
    const ctx2d = canvas.getContext('2d')
    ctx2d.fillStyle = configStore.config.bgColor
    ctx2d.fillRect(0, 0, canvas.width, canvas.height)
    const cvsCtx = new CvsContext(
        new CvsBlock(geo.scale, geo.x, geo.y,
            ctx2d as unknown as CanvasRenderingContext2D))
    useMainCvsDispatcher().renderMainCvs({
        //undefined = 生产普通全帧重渲染口径（矩形全量登记，站名 fob 可命中）
        movedStaNames: undefined,
        suppressRenderedCallback: true,
        ctx: cvsCtx,
    })
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, await canvas.encode('png'))
    process.stdout.write(`[perf] 末帧已落盘：${outPath}（视口 ${view.left},${view.top}-${view.right},${view.bottom}）\n`)
}
