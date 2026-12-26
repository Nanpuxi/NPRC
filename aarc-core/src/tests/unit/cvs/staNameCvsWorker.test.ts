// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useStaNameCvsWorker } from 'aarc-core/models/cvs/workers/staNameCvsWorker'
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore'
import { useStaNameRectStore, useStaNameMainRectStore } from 'aarc-core/models/stores/saveDerived/staNameRectStore'
import { useOnDetectStore } from 'aarc-core/models/stores/saveDerived/saveDerivedDerived/onDetectStore'
import { CvsBlock, CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import type { StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createEmptySave } from '../../helpers/saveFactory'

// 模拟 ctx2d：measureText 返回固定规则（每字符宽 10），绘制调用全部为空操作
function createMockCtx() {
  const ctx2d = {
    canvas: {},
    measureText(text: string) {
      return { width: text.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 4 }
    },
    fillText() {}, strokeText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    arc() {}, fill() {}, save() {}, restore() {}, translate() {}, rotate() {},
  }
  // scale=1, offset=0，逻辑坐标与设备坐标一致
  return new CvsContext(new CvsBlock(1, 0, 0, ctx2d as any))
}

describe('staNameCvsWorker - 空站名的包围盒处理', () => {
  beforeEach(() => {
    resetIdCounter()
    createTestPinia()
  })

  function setupPtWithName(name: string, nameS?: string) {
    const pt = createPoint(10, name)
    pt.nameS = nameS
    pt.nameP = [20, -10]
    pt.nameSize = 1
    pt.nameSSize = 1
    useSaveStore().save = createEmptySave({ points: [pt], lines: [createLine([10])] })
    return pt
  }

  it('站名置空后重新渲染应清除包围盒，且不再被命中', () => {
    const pt = setupPtWithName('车站A')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const mainRectStore = useStaNameMainRectStore()
    const ctx = createMockCtx()

    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()

    // 站名清空（含纯空白）后：drawText 返回 undefined，worker 应清除缓存的包围盒，
    // 否则旧矩形或历史写入的退化四边形（±Infinity/NaN）仍参与命中检测
    pt.name = '  '
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeUndefined()
    expect(mainRectStore.getStaNameMainRect(10)).toBeUndefined()

    const detect = useOnDetectStore()
    expect(detect.onStaName([120, 90])).toBeUndefined()
    expect(detect.onStaName([500, 500])).toBeUndefined()
  })

  it('needReportRect=false 的渲染不清除已登记的包围盒', () => {
    const pt = setupPtWithName('车站A')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const ctx = createMockCtx()

    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()

    pt.name = ''
    worker.renderPtName(ctx, pt, false, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()
  })

  it('主站名为空但副站名非空时仍登记包围盒', () => {
    const pt = setupPtWithName('', '副站名')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const ctx = createMockCtx()

    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()
  })
})

describe('staNameCvsWorker - meta.noStaName：编辑器内 0.4 淡化渲染、导出时不渲染（样式自绘站名）', () => {
  beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
  })
  afterEach(() => {
    unregisterStaStyle('no-name-style')
    useConfigStore().config.staStyleChain = []
  })

  /** 记录全部绘制调用的 mock ctx；alphas 记录每次文本绘制时的 globalAlpha */
  function createLoggingCtx() {
    const calls: string[] = []
    const alphas: (number | undefined)[] = []
    const ctx2d = {
      canvas: {},
      globalAlpha: 1,
      measureText(text: string) {
        return { width: text.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 4 }
      },
      fillText() { calls.push('fillText'); alphas.push(ctx2d.globalAlpha) },
      strokeText() { calls.push('strokeText'); alphas.push(ctx2d.globalAlpha) },
      beginPath() { calls.push('beginPath') },
      moveTo() { calls.push('moveTo') },
      lineTo() { calls.push('lineTo') },
      stroke() { calls.push('stroke') },
      arc() { calls.push('arc') },
      fill() { calls.push('fill') },
      save() {}, restore() {}, translate() {}, rotate() {},
    }
    return { calls, alphas, ctx: new CvsContext(new CvsBlock(1, 0, 0, ctx2d as any)) }
  }

  function setupPtWithName(name: string, nameS?: string) {
    const pt = createPoint(10, name)
    pt.nameS = nameS
    pt.nameP = [20, -10]
    pt.nameSize = 1
    pt.nameSSize = 1
    useSaveStore().save = createEmptySave({ points: [pt], lines: [createLine([10])] })
    return pt
  }

  /** 注册 meta 由参数决定的假样式并选用 */
  function useStyleWithMeta(meta: (info: unknown) => object) {
    const style: StationStyle = {
      id: 'no-name-style',
      displayName: '自绘站名',
      drawPoint() {}, drawCluster() {},
      meta: meta as StationStyle['meta']
    }
    registerStaStyle(style)
    useConfigStore().config.staStyleChain = [style.id]
    return style
  }

  it('meta.noStaName=true：编辑器内以 0.4 不透明度渲染站名（便于编辑），包围盒照常登记', () => {
    const pt = setupPtWithName('车站A', '副站名')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const { calls, alphas, ctx } = createLoggingCtx()

    useStyleWithMeta(() => ({ noStaName: true }))
    worker.renderPtName(ctx, pt, true, undefined, true)
    //编辑器内照常绘制（含引线与主/副站名），但所有文本绘制时 globalAlpha 被压到 0.4 以下
    expect(calls).toContain('fillText')
    expect(alphas.length).toBeGreaterThan(0)
    alphas.forEach(a => expect(a).toBeLessThanOrEqual(0.4))
    //carpet 描边 opacity 亦按比例淡化（0.8 * 0.4）
    const strokeIdx = calls.indexOf('strokeText')
    if(strokeIdx >= 0)
      expect(alphas[strokeIdx]).toBeCloseTo(0.32)
    //包围盒照常登记：站名仍可定位/拖动
    expect(rectStore.getStaNameRect(10)).toBeDefined()
    //绘制结束后 globalAlpha 已恢复
    expect(ctx.globalAlpha).toBe(1)
  })

  it('meta.noStaName=true：导出时不渲染站名与引线，并按"无站名"语义清除命中包围盒', () => {
    const pt = setupPtWithName('车站A', '副站名')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const { calls, ctx } = createLoggingCtx()

    //先以 default 渲染登记包围盒
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()
    expect(calls).toContain('fillText')

    //切到声明 noStaName 的样式并进入导出模式：整段（含引线/FOB 块）不绘制，包围盒清除
    useStyleWithMeta(() => ({ noStaName: true }))
    useRenderOptionsStore().exporting = true
    calls.length = 0
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toEqual([])
    expect(rectStore.getStaNameRect(10)).toBeUndefined()
    expect(useStaNameMainRectStore().getStaNameMainRect(10)).toBeUndefined()
  })

  it('needReportRect=false 的抑制渲染不清除已登记的包围盒', () => {
    const pt = setupPtWithName('车站A')
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const { calls, ctx } = createLoggingCtx()

    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(rectStore.getStaNameRect(10)).toBeDefined()

    useStyleWithMeta(() => ({ noStaName: true }))
    useRenderOptionsStore().exporting = true
    calls.length = 0
    worker.renderPtName(ctx, pt, false, undefined, true)
    expect(calls.filter(c => c === 'fillText')).toEqual([])
    expect(rectStore.getStaNameRect(10)).toBeDefined()
  })

  it('renderAllPtName 批量路径与 renderPtNameById 单点路径在导出时同样抑制', () => {
    setupPtWithName('车站A')
    useStyleWithMeta(info => (info as { id: number }).id === 10 ? { noStaName: true } : {})
    useRenderOptionsStore().exporting = true
    const worker = useStaNameCvsWorker()
    const { calls, ctx } = createLoggingCtx()

    worker.renderAllPtName(ctx, undefined, true)
    expect(calls.filter(c => c === 'fillText')).toEqual([])

    calls.length = 0
    worker.renderPtNameById(ctx, 10, true)
    expect(calls.filter(c => c === 'fillText')).toEqual([])
  })

  it('编辑器内 renderAllPtName 批量路径同样以 0.4 不透明度渲染被抑制站名', () => {
    setupPtWithName('车站A')
    useStyleWithMeta(info => (info as { id: number }).id === 10 ? { noStaName: true } : {})
    const worker = useStaNameCvsWorker()
    const { calls, alphas, ctx } = createLoggingCtx()

    worker.renderAllPtName(ctx, undefined, true)
    expect(calls).toContain('fillText')
    alphas.forEach(a => expect(a).toBeLessThanOrEqual(0.4))
  })

  it('meta 未声明 noStaName（default/空 meta）：照常渲染', () => {
    const pt = setupPtWithName('车站A')
    const worker = useStaNameCvsWorker()
    const { calls, ctx } = createLoggingCtx()

    //default 样式（短路路径）
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toContain('fillText')

    //自定义样式但 meta 不声明 noStaName
    calls.length = 0
    useStyleWithMeta(() => ({ hitRadius: 20 }))
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toContain('fillText')
  })
})

describe('staNameCvsWorker - meta.noLeader：样式声明不画引导线（编辑器与导出均不画）', () => {
  beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
  })
  afterEach(() => {
    unregisterStaStyle('no-leader-style')
    useConfigStore().config.staStyleChain = []
  })

  /** 记录绘制调用的 mock ctx；引导线是 renderPtNameBody 中唯一的 moveTo→lineTo→stroke 路径 */
  function createLoggingCtx() {
    const calls: string[] = []
    const ctx2d = {
      canvas: {},
      globalAlpha: 1,
      measureText(text: string) {
        return { width: text.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 4 }
      },
      fillText() { calls.push('fillText') },
      strokeText() { calls.push('strokeText') },
      beginPath() { calls.push('beginPath') },
      moveTo() { calls.push('moveTo') },
      lineTo() { calls.push('lineTo') },
      stroke() { calls.push('stroke') },
      arc() { calls.push('arc') },
      fill() { calls.push('fill') },
      save() {}, restore() {}, translate() {}, rotate() {},
    }
    return { calls, ctx: new CvsContext(new CvsBlock(1, 0, 0, ctx2d as any)) }
  }

  /** pt.noLeader=false（用户强制"有"引导线），排除自动判定距离的影响 */
  function setupPtWithLeader() {
    const pt = createPoint(10, '车站A')
    pt.nameP = [20, -10]
    pt.nameSize = 1
    pt.noLeader = false
    useSaveStore().save = createEmptySave({ points: [pt], lines: [createLine([10])] })
    return pt
  }

  function useStyleWithMeta(meta: (info: unknown) => object) {
    const style: StationStyle = {
      id: 'no-leader-style',
      displayName: '自绘引导线',
      drawPoint() {}, drawCluster() {},
      meta: meta as StationStyle['meta']
    }
    registerStaStyle(style)
    useConfigStore().config.staStyleChain = [style.id]
    return style
  }

  it('无样式声明（default/空 meta）：按用户设置照常画引导线', () => {
    const pt = setupPtWithLeader()
    const worker = useStaNameCvsWorker()
    const { calls, ctx } = createLoggingCtx()

    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toContain('lineTo')
    expect(calls).toContain('fillText')

    //自定义样式但不声明 noLeader：不影响
    calls.length = 0
    useStyleWithMeta(() => ({ hitRadius: 20 }))
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toContain('lineTo')
  })

  it('meta.noLeader=true：编辑器内不画引导线，站名文字照常（全不透明）', () => {
    const pt = setupPtWithLeader()
    const worker = useStaNameCvsWorker()
    const { calls, ctx } = createLoggingCtx()

    useStyleWithMeta(() => ({ noLeader: true }))
    worker.renderPtName(ctx, pt, true, undefined, true)
    //引导线被抑制（suppress 优先于用户强制"有"）
    expect(calls).not.toContain('lineTo')
    //站名文字照常渲染（未声明 noStaName，不走 0.4 半透明路径）
    expect(calls).toContain('fillText')
    expect(ctx.globalAlpha).toBe(1)
  })

  it('meta.noLeader=true：导出时同样不画引导线，站名与包围盒不受影响', () => {
    const pt = setupPtWithLeader()
    const worker = useStaNameCvsWorker()
    const rectStore = useStaNameRectStore()
    const { calls, ctx } = createLoggingCtx()

    useStyleWithMeta(() => ({ noLeader: true }))
    useRenderOptionsStore().exporting = true
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).not.toContain('lineTo')
    expect(calls).toContain('fillText')
    expect(rectStore.getStaNameRect(10)).toBeDefined()
  })

  it('meta.noLeader=false：不抑制，按用户设置照常画引导线', () => {
    const pt = setupPtWithLeader()
    const worker = useStaNameCvsWorker()
    const { calls, ctx } = createLoggingCtx()

    useStyleWithMeta(() => ({ noLeader: false }))
    worker.renderPtName(ctx, pt, true, undefined, true)
    expect(calls).toContain('lineTo')
  })
})
