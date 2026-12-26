// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { ensureDomStub } from '../../helpers/domStub'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { Save } from 'aarc-core/models/save'
import { createEmptySave, createPoint, createLine, resetIdCounter } from '../../helpers/saveFactory'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { useClusterCvsWorker } from 'aarc-core/models/cvs/workers/clusterCvsWorker'
import { useStaClusterStore } from 'aarc-core/models/stores/saveDerived/staClusterStore'
import { registerLabCjkFont } from '../../lab/labCjkFont'

/**
 * 团级录制局部化失效（clusterCvsWorker.ts，2026-11 性能）的正确性测试：
 * 编辑帧只重录"成员含变更点"的团、保留其余团的录制——
 * - 像素等价：先渲染再改点再渲染（局部补录路径），与"改点后冷渲染"（全量
 *   录制路径）逐字节一致（未受影响团的录制复用 ⟺ 重录产物相同）；
 * - 局部化生效：编辑帧后未受影响团的录制对象保留（引用相同）、受影响团重建；
 * - 结构变化（新增点）：保守全量，所有团录制重建。
 * 存档为代码内构造的两条分离线路（距离吸附聚类，两团独立），
 * 避免依赖 lab 目录的用户数据文件。同一用例内的多次渲染共用 pinia
 * （缓存状态跨渲染存活，局部化才有意义）。
 */

function buildTwoLineSave(): Save {
    resetIdCounter()
    //聚类是距离吸附（snapOctaClingPtPtDist=25）：同线点距 20 成团，两线相距足够远保证两团独立
    const mk = (id: number, name: string, x: number, y: number) => {
        const p = createPoint(id, name)
        p.pos = [x, y]
        return p
    }
    return createEmptySave({
        points: [
            mk(1, '甲一', 100, 200), mk(2, '甲二', 120, 200),
            mk(3, '甲三', 140, 200), mk(4, '甲四', 160, 200),
            mk(11, '乙一', 600, 700), mk(12, '乙二', 620, 700),
            mk(13, '乙三', 640, 700), mk(14, '乙四', 660, 700),
        ],
        lines: [
            createLine([1, 2, 3, 4], { color: '#cc0000' }),
            createLine([11, 12, 13, 14], { color: '#0000cc' }),
        ],
        meta: { textTagIconsVersion: 1 },
    })
}

function movePt2(save: Save) {
    const pt = save.points.find(p => p.id === 2)!
    pt.pos = [115, 210]
}

/** 与 perfLabPng 同口径的最小 headless 渲染台：一次装载，可多次渲染当前存档状态 */
async function setupHarness(save: Save) {
    ensureDomStub()
    const g = globalThis as Record<string, unknown>
    if (typeof g.window === 'undefined') {
        g.window = {
            location: { origin: 'http://test' },
            navigator: { userAgent: 'test' },
            setTimeout: globalThis.setTimeout,
            clearTimeout: globalThis.clearTimeout,
        }
    }
    await registerLabCjkFont()
    const { createCanvas } = await import('@napi-rs/canvas')
    createTestPinia()
    const saveStore = useSaveStore()
    saveStore.save = normalizeSave(JSON.parse(JSON.stringify(save)))
    const configStore = useConfigStore()
    configStore.readConfigFromSave()
    saveStore.ensureLinesOrdered()
    useCvsBlocksControlStore().blocksControl = [{
        idx: 0, widthRatio: 1, heightRatio: 1, leftRatio: 0, topRatio: 0,
        canvasWidth: saveStore.cvsWidth, canvasHeight: saveStore.cvsHeight, key: 1,
    }]
    const canvas = createCanvas(saveStore.cvsWidth, saveStore.cvsHeight)
    const ctx2d = canvas.getContext('2d')
    ctx2d.fillStyle = configStore.config.bgColor
    ctx2d.fillRect(0, 0, canvas.width, canvas.height)
    const cvsCtx = new CvsContext(
        new CvsBlock(1, 0, 0, ctx2d as unknown as CanvasRenderingContext2D))
    const dispatcher = useMainCvsDispatcher()
    return {
        /** 渲染用的存档对象（store 内的那份；测试的修改必须落在这上面） */
        save: saveStore.save,
        /** 渲染当前存档状态，返回整帧 PNG 字节（渲染前清底，帧输出确定） */
        async render(): Promise<Buffer> {
            ctx2d.fillStyle = configStore.config.bgColor
            ctx2d.fillRect(0, 0, canvas.width, canvas.height)
            dispatcher.renderMainCvs({
                movedStaNames: [],
                suppressRenderedCallback: true,
                ctx: cvsCtx,
            })
            return Buffer.from(await canvas.encode('png'))
        },
        recRefs: () => useClusterCvsWorker().clusterRecStatsForTest(),
    }
}

/** 像素级比较：napi-rs 的 PNG 编码在重复渲染间可能产出不同字节（元数据），
 *  正确性以解码后的 RGBA 为准 */
async function pngPixelsEqual(pngA: Buffer, pngB: Buffer): Promise<boolean> {
    const { createCanvas, Image } = await import('@napi-rs/canvas')
    const imgA = new Image(); imgA.src = pngA
    const imgB = new Image(); imgB.src = pngB
    if (imgA.width !== imgB.width || imgA.height !== imgB.height)
        return false
    const c = createCanvas(imgA.width, imgA.height)
    const ctx = c.getContext('2d')
    ctx.drawImage(imgA, 0, 0)
    const dA = ctx.getImageData(0, 0, imgA.width, imgA.height)
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(imgB, 0, 0)
    const dB = ctx.getImageData(0, 0, imgB.width, imgB.height)
    for (let i = 0; i < dA.data.length; i++) {
        if (dA.data[i] !== dB.data[i])
            return false
    }
    return true
}

describe('团级录制局部化失效（编辑帧只重录受影响团）', () => {
    it('局部补录渲染与全量冷渲染像素一致', async () => {
        // A：渲染 → 改线1的点2 → 再渲染（第二次走局部化补录路径）
        const a = await setupHarness(buildTwoLineSave())
        await a.render()
        movePt2(a.save)
        const pngA = await a.render()
        // B：先改点再渲染（冷渲染，全量录制路径）
        const saveB = buildTwoLineSave()
        movePt2(saveB)
        const b = await setupHarness(saveB)
        const pngB = await b.render()
        expect(await pngPixelsEqual(pngA, pngB)).toBe(true)
    })

    it('编辑帧后未受影响团的录制保留、受影响团被补录', async () => {
        const h = await setupHarness(buildTwoLineSave())
        await h.render()
        const recBefore = h.recRefs().recRefs
        movePt2(h.save)
        await h.render()
        const stats = h.recRefs()
        //移动后仍为两团（增量聚类维持吸附）；线1团（含点2，邻点签名同步失配）被作废补录
        expect(stats.total).toBe(2)
        expect(stats.recorded).toBe(stats.total)
        //局部化证据：线2团的录制对象经编辑帧仍保留（引用相同），线1团被重建
        const recAfter = stats.recRefs
        const kept = recAfter.filter(r => r && recBefore.includes(r)).length
        expect(kept).toBe(1)
    })

    it('结构变化（新增点）保守重建全部团录制', async () => {
        const h = await setupHarness(buildTwoLineSave())
        await h.render()
        const recBefore = h.recRefs().recRefs
        //模拟真实编辑路径：新点入档 + 增量更新聚类（直接 push 数据不触发聚类更新，
        //staClusterStore 靠编辑操作驱动增量，见 docs/cluster.md 7.4）
        const newPt: Save['points'][number] = { ...createPoint(5, '甲五'), pos: [180, 200] }
        h.save.points.push(newPt)
        h.save.lines[0].pts.push(5)
        useStaClusterStore().updateClustersBecauseOf(newPt)
        await h.render()
        const stats = h.recRefs()
        expect(stats.recorded).toBe(stats.total)
        expect(stats.total).toBeGreaterThanOrEqual(2)
        //保守全量：没有任何编辑前的录制对象被保留
        const kept = stats.recRefs.filter(r => r && recBefore.includes(r)).length
        expect(kept).toBe(0)
    })
})
