// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { isReactive, reactive } from 'vue'
import { ControlPointDir, ControlPointLinkType, ControlPointRunningDir, ControlPointSta } from 'aarc-core/models/save'
import { StaCanvasRecorder } from 'aarc-core/models/cvs/staStyle/adapters'
import {
    SandboxedStaStyle, StaStyleSessionLike, buildSandboxStyleCode, createSandboxedStaStyle,
    recordStaStyleSamples, staStyleUpdateRerender
} from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { getStaStyle, listStaStyles, registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { validateStaInstructions, validateStaMeta, STA_INSTRUCTION_COUNT_LIMIT, STA_IMAGE_DATAURL_MAX } from 'aarc-core/models/cvs/staStyle/validate'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { StaClusterInfo, StaInstruction, StaLinkInfo, StaPointInfo, StaRenderFrameContext } from 'aarc-core/models/cvs/staStyle/types'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useClusterCvsWorker } from 'aarc-core/models/cvs/workers/clusterCvsWorker'
import { collectPointInfo, getStaPalette } from 'aarc-core/models/cvs/staStyle/collect'
import { formalize } from 'aarc-core/utils/lineUtils/formalize'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createEmptySave } from '../../helpers/saveFactory'

const frame = (): StaRenderFrameContext => ({
    exporting: false,
    transparentMode: false,
    palette: {
        bg: '#ffffff', mark: '#999', markActive: '#000', staFill: '#ffffff',
        exchange: '#999999', linkMark: '#ccc',
        staSize: 10, staLineWidth: 4, bareSize: 12, bareLineWidth: 3, lineWidth: 14,
        nameFont: { fontSize: 26, font: '', weight: '', style: '', color: '#000000' },
        nameSubFont: { fontSize: 18, font: '', weight: '', style: '', color: '#888888' }
    }
})
const mkPointInfo = (id: number, x = 0, y = 0): StaPointInfo => ({
    id, pos: [x, y], dir: ControlPointDir.vertical, free: false,
    sta: ControlPointSta.plain, size: 1, relatedLines: [], active: false
})
const mkClusterInfo = (ids: number[]): StaClusterInfo => ({
    pts: ids.map(id => mkPointInfo(id, id * 10, 0)),
    outline: [[0, 0], [20, 0], [20, 10], [0, 10]],
    maxStaSize: 1, isFromLink: false, bbox: [0, 0, 20, 10], ill: false
})
const mkLinkInfo = (endIds: [number, number], type = ControlPointLinkType.fat): StaLinkInfo => ({
    endIds, pts: [[0, 0], [100, 0]], type,
    sizeRatio: 1, staEnds: [true, true], endSizes: [1, 1], active: false
})
const flush = () => new Promise(r => setTimeout(r, 0))

function makeFakeSession(handler: (path: string, args: unknown[]) => unknown){
    const calls: { path: string, args: unknown[] }[] = []
    const session: StaStyleSessionLike & { calls: typeof calls } = {
        calls,
        invoke(path: string, ...args: unknown[]){
            calls.push({ path, args })
            return Promise.resolve().then(() => handler(path, args))
        },
        terminate(){}
    }
    return session
}

/** 自定义录制的标志指令：fillStyle #123456 + fillRect（与 default 兜底内容明显不同） */
const customPointIntr = (info: StaPointInfo): StaInstruction[] => [
    { op: 'set', p: 'fillStyle', v: '#123456' },
    { op: 'call', m: 'fillRect', args: [info.pos[0], info.pos[1], 4, 4] }
]

describe('录制校验器（validateStaInstructions，文档 5.5）', () => {
    it('合法录制通过（含 ColorRef 与 clusterRule）', () => {
        expect(validateStaInstructions([
            { op: 'set', p: 'fillStyle', v: '#fff' },
            { op: 'set', p: 'strokeStyle', v: { $colorRef: 'line', lineId: 3, clusterRule: 'any' } },
            { op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: 3, atPt: 7 } },
            { op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'exchange', clusterRule: 'all' } },
            { op: 'set', p: 'lineWidth', v: 2 },
            { op: 'set', p: 'globalAlpha', v: 0.5 },
            { op: 'set', p: 'lineJoin', v: 'round' },
            { op: 'set', p: 'lineCap', v: 'square' },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'moveTo', args: [0, 0] },
            { op: 'call', m: 'arc', args: [0, 0, 5, 0, Math.PI * 2] },
            { op: 'call', m: 'arc', args: [0, 0, 5, 0, Math.PI, true] },
            { op: 'call', m: 'strokeRect', args: [1, 2, 3, 4] },
            { op: 'call', m: 'setLineDash', args: [[2, 3]] },
            { op: 'call', m: 'stroke' },
        ])).toBeUndefined()
        expect(validateStaInstructions([])).toBeUndefined()
    })
    it('结构非法：非数组/非对象条目/非法 op/非法属性/未知操作', () => {
        expect(validateStaInstructions('x')).toBeTruthy()
        expect(validateStaInstructions([null])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'hack' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'font', v: 'x' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: [1, 2, 3, 4] }])).toBeTruthy()
    })
    it('数值必须有限：拒绝 NaN/Infinity/非数值', () => {
        expect(validateStaInstructions([{ op: 'call', m: 'moveTo', args: [NaN, 0] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'lineTo', args: [0, Infinity] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'lineWidth', v: NaN }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'setLineDash', args: [[1, 'x']] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'arc', args: [0, 0, 5, 0, 6, 'yes'] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'moveTo', args: [1] }])).toBeTruthy()
    })
    it('曲线族指令：参数个数/有限性/布尔与 radii 校验（2026-10-27 扩两侧）', () => {
        //quadratic/bezier/arcTo/ellipse/roundRect 全形态合法
        expect(validateStaInstructions([
            { op: 'call', m: 'quadraticCurveTo', args: [1, 2, 3, 4] },
            { op: 'call', m: 'bezierCurveTo', args: [1, 2, 3, 4, 5, 6] },
            { op: 'call', m: 'arcTo', args: [1, 2, 3, 4, 5] },
            { op: 'call', m: 'ellipse', args: [0, 0, 5, 3, 0, 0, Math.PI] },
            { op: 'call', m: 'ellipse', args: [0, 0, 5, 3, 0, 0, Math.PI, true] },
            { op: 'call', m: 'roundRect', args: [1, 2, 3, 4, 5] },
            { op: 'call', m: 'roundRect', args: [1, 2, 3, 4, [1, 2, 3, 4]] },
        ])).toBeUndefined()
        //个数/有限性/布尔/radii 结构非法
        expect(validateStaInstructions([{ op: 'call', m: 'bezierCurveTo', args: [1, 2, 3, 4, 5] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'quadraticCurveTo', args: [1, 2, NaN, 4] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'arcTo', args: [1, 2, 3, 4, Infinity] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'ellipse', args: [0, 0, 5, 3, 0, 0, Math.PI, 'yes'] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'roundRect', args: [1, 2, 3, 4, 'r'] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'roundRect', args: [1, 2, 3, 4, [1, 2]] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'roundRect', args: [1, 2, 3, 4, [1, 2, NaN, 4]] }])).toBeTruthy()
    })
    it('渐变与 drawImage 指令校验（约束 5 句柄间接，2026-10-27）', () => {
        const img = 'data:image/png;base64,iVBORw0KGgo='
        //合法：线性/径向渐变定义、字符串与 ColorRef 色标、画笔引用、drawImage
        expect(validateStaInstructions([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradient', id: 1, kind: 'radial', args: [0, 0, 2, 0, 0, 8] },
            { op: 'gradientStop', id: 0, offset: 0, v: '#fff' },
            { op: 'gradientStop', id: 1, offset: 1, v: { $colorRef: 'palette', key: 'bg' } },
            { op: 'set', p: 'fillStyle', v: { $gradientRef: 0 } },
            { op: 'set', p: 'strokeStyle', v: { $gradientRef: 1 } },
            { op: 'call', m: 'drawImage', args: [img, 1, 2, 3, 4] },
        ])).toBeUndefined()
        //渐变定义非法：kind/args 个数/id 非有限/id 重复
        expect(validateStaInstructions([{ op: 'gradient', id: 0, kind: 'conic', args: [0, 0, 10, 0] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'gradient', id: NaN, kind: 'linear', args: [0, 0, 10, 0] }])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
        ])).toBeTruthy()
        //色标非法：引用未定义渐变/offset 越界/嵌套渐变引用
        expect(validateStaInstructions([{ op: 'gradientStop', id: 9, offset: 0, v: '#fff' }])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradientStop', id: 0, offset: 1.5, v: '#fff' },
        ])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradientStop', id: 0, offset: 0.5, v: { $gradientRef: 0 } },
        ])).toBeTruthy()
        //画笔引用未定义渐变/引用先于定义（回放器按序重建）
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $gradientRef: 3 } }])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'set', p: 'fillStyle', v: { $gradientRef: 0 } },
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 0, 10, 0] },
        ])).toBeTruthy()
        //drawImage 非法：http URL/非 image MIME/非 base64/坐标非有限
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: ['http://x/a.png', 1, 2, 3, 4] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: ['data:text/plain;base64,AA==', 1, 2, 3, 4] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: ['data:image/svg+xml,<svg/>', 1, 2, 3, 4] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: [img, 1, 2, NaN, 4] }])).toBeTruthy()
        //超长 data URL 拒绝
        const hugeUrl = `data:image/png;base64,${'A'.repeat(STA_IMAGE_DATAURL_MAX)}`
        expect(validateStaInstructions([{ op: 'call', m: 'drawImage', args: [hugeUrl, 1, 2, 3, 4] }])).toBeTruthy()
    })
    it('pattern 指令校验（约束 5，2026-10-27）', () => {
        const img = 'data:image/png;base64,iVBORw0KGgo='
        //合法：pattern 定义先于画笔引用
        expect(validateStaInstructions([
            { op: 'pattern', id: 0, v: img, repeat: 'repeat' },
            { op: 'pattern', id: 1, v: img, repeat: 'no-repeat' },
            { op: 'set', p: 'fillStyle', v: { $patternRef: 0 } },
            { op: 'set', p: 'strokeStyle', v: { $patternRef: 1 } },
        ])).toBeUndefined()
        //定义非法：repeat 枚举/URL 结构/负 id/id 重复
        expect(validateStaInstructions([{ op: 'pattern', id: 0, v: img, repeat: 'diagonal' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'pattern', id: 0, v: 'http://x/a.png', repeat: 'repeat' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'pattern', id: -1, v: img, repeat: 'repeat' }])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'pattern', id: 0, v: img, repeat: 'repeat' },
            { op: 'pattern', id: 0, v: img, repeat: 'repeat' },
        ])).toBeTruthy()
        //引用未定义/引用先于定义
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $patternRef: 2 } }])).toBeTruthy()
        expect(validateStaInstructions([
            { op: 'set', p: 'fillStyle', v: { $patternRef: 0 } },
            { op: 'pattern', id: 0, v: img, repeat: 'repeat' },
        ])).toBeTruthy()
        //色标引用 pattern 拒绝
        expect(validateStaInstructions([
            { op: 'pattern', id: 0, v: img, repeat: 'repeat' },
            { op: 'gradient', id: 1, kind: 'linear', args: [0, 0, 10, 0] },
            { op: 'gradientStop', id: 1, offset: 0, v: { $patternRef: 0 } },
        ])).toBeTruthy()
    })
    it('颜色引用校验：palette key / lineId / clusterRule / atPt', () => {
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'nope' } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: 'x' } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: 1, clusterRule: 'all!' } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: 1, atPt: NaN } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: 1, atPt: 'x' } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'bg', atPt: 1 } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'magic' } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'fillStyle', v: 42 }])).toBeTruthy()
    })
    it('指令条数上限', () => {
        const huge = Array.from({ length: STA_INSTRUCTION_COUNT_LIMIT + 1 }, () => ({ op: 'call', m: 'beginPath' }))
        expect(validateStaInstructions(huge)).toBeTruthy()
        expect(validateStaInstructions(huge.slice(1))).toBeUndefined()
    })
    it('文本绘制指令：fillText/strokeText/font/textAlign/textBaseline 合法与非法', () => {
        expect(validateStaInstructions([
            { op: 'set', p: 'font', v: { fontSize: 12 } },
            { op: 'set', p: 'font', v: { fontSize: 12, font: 'SimHei', weight: 'bold', style: 'italic' } },
            { op: 'set', p: 'textAlign', v: 'center' },
            { op: 'set', p: 'textBaseline', v: 'middle' },
            { op: 'call', m: 'fillText', args: ['站名', 1, 2] },
            { op: 'call', m: 'strokeText', args: ['sub', 3, 4] },
        ])).toBeUndefined()
        //font 必须是对象且 fontSize 有限；font/weight/style 必须是字符串
        expect(validateStaInstructions([{ op: 'set', p: 'font', v: '12px' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'font', v: { fontSize: NaN } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'font', v: { fontSize: 12, weight: 700 } }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'font', v: null }])).toBeTruthy()
        //textAlign/textBaseline 枚举校验
        expect(validateStaInstructions([{ op: 'set', p: 'textAlign', v: 'justify' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'set', p: 'textBaseline', v: 'baseline' }])).toBeTruthy()
        //fillText/strokeText：首参字符串、坐标有限
        expect(validateStaInstructions([{ op: 'call', m: 'fillText', args: [1, 2, 3] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'fillText', args: ['x', Infinity, 3] }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'strokeText', args: ['x', 1] }])).toBeTruthy()
    })
    it('meta 校验：字段白名单（hitRadius/omitPadding/nameSize/noStaName/noLeader）与类型', () => {
        expect(validateStaMeta({})).toBeUndefined()
        expect(validateStaMeta({ hitRadius: 10, omitPadding: 20, nameSize: 1.5 })).toBeUndefined()
        expect(validateStaMeta({ noStaName: true })).toBeUndefined()
        expect(validateStaMeta({ noStaName: false })).toBeUndefined()
        expect(validateStaMeta({ noLeader: true })).toBeUndefined()
        expect(validateStaMeta({ noLeader: false })).toBeUndefined()
        expect(validateStaMeta({ hitRadius: NaN })).toBeTruthy()
        expect(validateStaMeta({ hitRadius: Infinity })).toBeTruthy()
        expect(validateStaMeta({ noStaName: 1 })).toBeTruthy()
        expect(validateStaMeta({ noStaName: 'yes' })).toBeTruthy()
        expect(validateStaMeta({ noLeader: 0 })).toBeTruthy()
        expect(validateStaMeta({ noLeader: 'yes' })).toBeTruthy()
        expect(validateStaMeta({ nope: 1 })).toBeTruthy()
        expect(validateStaMeta('x')).toBeTruthy()
        expect(validateStaMeta([])).toBeTruthy()
    })
    it('defer/none 指令：单独成组合法（委托 default / 显式不画），与其他指令混用非法', () => {
        expect(validateStaInstructions([{ op: 'defer' }])).toBeUndefined()
        expect(validateStaInstructions([{ op: 'none' }])).toBeUndefined()
        expect(validateStaInstructions([{ op: 'defer' }, { op: 'call', m: 'fill' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'call', m: 'fill' }, { op: 'defer' }])).toBeTruthy()
        expect(validateStaInstructions([{ op: 'none' }, { op: 'call', m: 'fill' }])).toBeTruthy()
    })
})

describe('沙箱 prelude/epilogue（本地 eval 模拟沙箱语义）', () => {
    /** 模拟 sandbox-runner 的代码包装：register/call 以参数注入，代码包进 async IIFE */
    function runCodeLocally(code: string){
        const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
        const fn = new Function('register', 'call', `return (async function(){ ${code} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
            (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
        return { registered, done }
    }
    const userScript = `
register('staStyle', {
    id: 'my-style',
    displayName: '我的样式',
    drawPoint(info, ctx, frame){
        ctx.fillStyle = frame.palette.bg
        ctx.lineWidth = 2
        ctx.lineWidth = ctx.lineWidth * 2
        ctx.beginPath()
        ctx.arc(info.pos[0], info.pos[1], 10 * info.size, 0, 6.2832)
        ctx.fill()
    },
    drawCluster(info, layers, frame){
        layers.body.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
        layers.body.lineWidth = 12 * info.maxStaSize
        layers.body.beginPath()
        layers.body.moveTo(info.outline[0][0], info.outline[0][1])
        layers.body.stroke()
    },
    meta: function(info){
        return { hitRadius: (info.size || info.maxStaSize) * 12 }
    }
})
`
    it('捕获用户样式并注册 staStyleHost；drawPoints 批量返回录制（含属性读回）', async () => {
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(userScript))
        await done
        expect(registered['staStyle']).toBeTruthy()
        const host = registered['staStyleHost']
        expect(host).toBeTruthy()
        expect(host.styleMeta()).toEqual({ id: 'my-style', displayName: '我的样式' })
        //styleMetas：批量取 meta()，缺省 meta 方法的脚本回退空对象
        expect(host.styleMetas([mkPointInfo(1, 5, 6)])).toEqual([{ hitRadius: 12 }])
        expect(host.styleMetas([mkClusterInfo([1, 2])])).toEqual([{ hitRadius: 12 }])
        const res = host.drawPoints([mkPointInfo(1, 5, 6)], frame()) as StaInstruction[][]
        expect(res).toHaveLength(1)
        expect(res[0]).toEqual([
            { op: 'set', p: 'fillStyle', v: '#ffffff' },
            { op: 'set', p: 'lineWidth', v: 2 },
            { op: 'set', p: 'lineWidth', v: 4 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'arc', args: [5, 6, 10, 0, 6.2832] },
            { op: 'call', m: 'fill' },
        ])
        expect(validateStaInstructions(res[0])).toBeUndefined()
    })
    it('渐变与 drawImage 录制：句柄录为 gradient/gradientStop 指令与 $gradientRef 引用', async () => {
        const gradScript = `
register('staStyle', {
    id: 'grad-style',
    displayName: '渐变样式',
    drawPoint(info, ctx, frame){
        var g = ctx.createLinearGradient(info.pos[0] - 5, info.pos[1], info.pos[0] + 5, info.pos[1])
        g.addColorStop(0, '#ffffff')
        g.addColorStop(1, { $colorRef: 'palette', key: 'exchange' })
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(info.pos[0], info.pos[1], 5, 0, 6.2832)
        ctx.fill()
        ctx.drawImage('data:image/png;base64,iVBORw0KGgo=', info.pos[0], info.pos[1], 8, 8)
    },
    drawCluster(info, layers, frame){ layers.body.drawNothing() }
})
`
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(gradScript))
        await done
        const host = registered['staStyleHost']
        const res = host.drawPoints([mkPointInfo(1, 5, 6)], frame()) as StaInstruction[][]
        expect(res[0]).toEqual([
            { op: 'gradient', id: 0, kind: 'linear', args: [0, 6, 10, 6] },
            { op: 'gradientStop', id: 0, offset: 0, v: '#ffffff' },
            { op: 'gradientStop', id: 0, offset: 1, v: { $colorRef: 'palette', key: 'exchange' } },
            { op: 'set', p: 'fillStyle', v: { $gradientRef: 0 } },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'arc', args: [5, 6, 5, 0, 6.2832] },
            { op: 'call', m: 'fill' },
            { op: 'call', m: 'drawImage', args: ['data:image/png;base64,iVBORw0KGgo=', 5, 6, 8, 8] },
        ])
        expect(validateStaInstructions(res[0])).toBeUndefined()
    })
    it('pattern 录制：createPattern 返回可克隆标记、录为 pattern 指令', async () => {
        const patternScript = `
register('staStyle', {
    id: 'pat-style',
    displayName: '图案样式',
    drawPoint(info, ctx, frame){
        ctx.fillStyle = ctx.createPattern('data:image/png;base64,iVBORw0KGgo=', 'repeat-x')
        ctx.fillRect(info.pos[0], info.pos[1], 8, 8)
    },
    drawCluster(info, layers, frame){ layers.body.drawNothing() }
})
`
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(patternScript))
        await done
        const res = registered['staStyleHost'].drawPoints([mkPointInfo(1, 5, 6)], frame()) as StaInstruction[][]
        expect(res[0]).toEqual([
            { op: 'pattern', id: 0, v: 'data:image/png;base64,iVBORw0KGgo=', repeat: 'repeat-x' },
            { op: 'set', p: 'fillStyle', v: { $patternRef: 0 } },
            { op: 'call', m: 'fillRect', args: [5, 6, 8, 8] },
        ])
        expect(validateStaInstructions(res[0])).toBeUndefined()
    })
    it('styleMeta 透传脚本声明的 clusterZOrder（未声明时缺省 undefined）', async () => {
        const zScript = `
register('staStyle', {
    id: 'z-style',
    clusterZOrder: 'under',
    drawPoint(info, ctx){ ctx.fillRect(info.pos[0], info.pos[1], 2, 2) },
    drawCluster(info, layers){}
})
`
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(zScript))
        await done
        expect(registered['staStyleHost'].styleMeta())
            .toEqual({ id: 'z-style', displayName: undefined, clusterZOrder: 'under' })
        //userScript 未声明 clusterZOrder → undefined
        const r2 = runCodeLocally(buildSandboxStyleCode(userScript))
        await r2.done
        expect((r2.registered['staStyleHost'].styleMeta() as { clusterZOrder?: unknown }).clusterZOrder).toBeUndefined()
    })
    it('drawClusters 返回五槽录制', async () => {
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(userScript))
        await done
        const res = registered['staStyleHost'].drawClusters([mkClusterInfo([1, 2])], frame()) as Record<string, StaInstruction[]>[]
        expect(res).toHaveLength(1)
        expect(res[0].body).toEqual([
            { op: 'set', p: 'strokeStyle', v: { $colorRef: 'palette', key: 'exchange' } },
            { op: 'set', p: 'lineWidth', v: 12 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'moveTo', args: [0, 0] },
            { op: 'call', m: 'stroke' },
        ])
        //没画的槽归一为委托 default（"空着 = 默认"语义）
        expect(res[0].carpet).toEqual([{ op: 'defer' }])
        expect(res[0].core).toEqual([{ op: 'defer' }])
        expect(res[0].linkMark).toEqual([{ op: 'defer' }])
        expect(res[0].top).toEqual([{ op: 'defer' }])
    })
    it('文本绘制录制：fillText/strokeText 与 font/textAlign/textBaseline 属性（含读回）', async () => {
        const textScript = `
register('staStyle', {
    id: 'text-style',
    drawPoint(info, ctx){
        ctx.font = { fontSize: 6 * info.size, weight: 'bold' }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#000000'
        ctx.fillText(info.name || '', info.pos[0], info.pos[1])
        ctx.font = { fontSize: ctx.font.fontSize * 0.6 }  //属性读回
        ctx.strokeText(info.nameS || '', info.pos[0], info.pos[1] + 4)
    },
    drawCluster(info, layers){}
})
`
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(textScript))
        await done
        const res = registered['staStyleHost'].drawPoints(
            [{ ...mkPointInfo(1, 5, 6), name: '车站甲', nameS: 'Sub' }], frame()) as StaInstruction[][]
        expect(res[0]).toEqual([
            { op: 'set', p: 'font', v: { fontSize: 6, weight: 'bold' } },
            { op: 'set', p: 'textAlign', v: 'center' },
            { op: 'set', p: 'textBaseline', v: 'middle' },
            { op: 'set', p: 'fillStyle', v: '#000000' },
            { op: 'call', m: 'fillText', args: ['车站甲', 5, 6] },
            { op: 'set', p: 'font', v: { fontSize: 3.5999999999999996 } },
            { op: 'call', m: 'strokeText', args: ['Sub', 5, 10] },
        ])
        expect(validateStaInstructions(res[0])).toBeUndefined()
    })
    it('未注册 staStyle 的脚本在 epilogue 抛错', async () => {
        const { done } = runCodeLocally(buildSandboxStyleCode('var x = 1;'))
        await expect(done).rejects.toThrow(/register\("staStyle"/)
    })

    const deferScript = `
register('staStyle', {
    id: 'defer-style',
    drawPoint(info, ctx){
        if(info.id === 1) return 'default'               //显式委托整个点
        if(info.id === 2){ ctx.fillRect(0,0,1,1); ctx.deferToDefault(); return }  //defer 优先于已录内容
        if(info.id === 3) throw new Error('这个点画不了')  //单单元抛错
        if(info.id === 5) return                         //一笔不画 = 委托 default
        if(info.id === 6){ ctx.fillRect(0,0,1,1); ctx.drawNothing(); return }  //显式不画（优先于已录内容）
        if(info.id === 7) return 'none'                  //显式不画（return 形式）
        ctx.fillStyle = '#123456'; ctx.fillRect(info.pos[0], info.pos[1], 4, 4)
    },
    drawCluster(info, layers){
        if(info.maxStaSize > 100) return 'default'       //显式委托整个团
        layers.carpet.deferToDefault()                   //槽级委托
        layers.core.drawNothing()                        //槽级显式不画
        layers.body.strokeStyle = '#222'
        layers.body.beginPath(); layers.body.stroke()
    }
})
`
    it('部分自绘协议：空=委托 default；return "none"/drawNothing 显式不画；单单元抛错 → $unitError', async () => {
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(deferScript))
        await done
        const host = registered['staStyleHost']
        const res = host.drawPoints([1, 2, 3, 4, 5, 6, 7].map(id => mkPointInfo(id, 7, 8)), frame()) as unknown[]
        expect(res[0]).toEqual([{ op: 'defer' }])            //return 'default'
        expect(res[1]).toEqual([{ op: 'defer' }])            //deferToDefault
        expect(res[2]).toEqual({ $unitError: '这个点画不了' })
        expect(res[3]).toEqual([                             //正常自绘
            { op: 'set', p: 'fillStyle', v: '#123456' },
            { op: 'call', m: 'fillRect', args: [7, 8, 4, 4] }
        ])
        expect(res[4]).toEqual([{ op: 'defer' }])            //空录制归一为委托
        expect(res[5]).toEqual([{ op: 'none' }])             //drawNothing
        expect(res[6]).toEqual([{ op: 'none' }])             //return 'none'
        //槽级：carpet 委托、body 自绘、core 显式不画、linkMark/top 空着（= 委托）
        const cl = host.drawClusters([mkClusterInfo([1, 2])], frame()) as Record<string, StaInstruction[]>[]
        expect(cl[0].carpet).toEqual([{ op: 'defer' }])
        expect(cl[0].body).toEqual([
            { op: 'set', p: 'strokeStyle', v: '#222' },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'stroke' }
        ])
        expect(cl[0].core).toEqual([{ op: 'none' }])
        expect(cl[0].linkMark).toEqual([{ op: 'defer' }])
        expect(cl[0].top).toEqual([{ op: 'defer' }])
        //整团委托：五槽全部 defer
        const big = { ...mkClusterInfo([1, 2]), maxStaSize: 999 }
        const clAll = host.drawClusters([big], frame()) as Record<string, StaInstruction[]>[]
        for(const s of ['carpet', 'body', 'core', 'linkMark', 'top'] as const)
            expect(clAll[0][s]).toEqual([{ op: 'defer' }])
    })

    const linkScript = `
register('staStyle', {
    id: 'link-style',
    drawPoint(info, ctx){},
    drawCluster(info, layers){},
    drawLink(info, layers){
        if(info.type === 2) return 'none'                //dot 链接显式不画
        layers.carpet.deferToDefault()                   //槽级委托
        layers.body.strokeStyle = '#abcabc'
        layers.body.lineWidth = info.sizeRatio * 3
        layers.body.beginPath()
        layers.body.moveTo(info.pts[0][0], info.pts[0][1])
        layers.body.lineTo(info.pts[1][0], info.pts[1][1])
        layers.body.stroke()
        //core 一笔不画 = 委托 default
    }
})
`
    const noLinkScript = `
register('staStyle', {
    id: 'no-link-style',
    drawPoint(info, ctx){},
    drawCluster(info, layers){}
})
`
    it('drawLinks：三槽录制；槽级 defer/none/空槽归一；脚本无 drawLink 全槽委托', async () => {
        const { registered, done } = runCodeLocally(buildSandboxStyleCode(linkScript))
        await done
        const host = registered['staStyleHost']
        const fat = mkLinkInfo([1, 2], ControlPointLinkType.fat)
        const res = host.drawLinks([fat], frame()) as Record<string, StaInstruction[]>[]
        expect(res[0].carpet).toEqual([{ op: 'defer' }])
        expect(res[0].body).toEqual([
            { op: 'set', p: 'strokeStyle', v: '#abcabc' },
            { op: 'set', p: 'lineWidth', v: 3 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'moveTo', args: [0, 0] },
            { op: 'call', m: 'lineTo', args: [100, 0] },
            { op: 'call', m: 'stroke' }
        ])
        expect(res[0].core).toEqual([{ op: 'defer' }])
        //整链显式不画
        const dot = mkLinkInfo([3, 4], ControlPointLinkType.dot)
        const resNone = host.drawLinks([dot], frame()) as Record<string, StaInstruction[]>[]
        for(const s of ['carpet', 'body', 'core'] as const)
            expect(resNone[0][s]).toEqual([{ op: 'none' }])
        //脚本未提供 drawLink：全部槽位委托 default（向后兼容）
        const { registered: reg2, done: done2 } = runCodeLocally(buildSandboxStyleCode(noLinkScript))
        await done2
        const res2 = reg2['staStyleHost'].drawLinks([fat], frame()) as Record<string, StaInstruction[]>[]
        for(const s of ['carpet', 'body', 'core'] as const)
            expect(res2[0][s]).toEqual([{ op: 'defer' }])
    })
})

describe('SandboxedStaStyle 宿主逻辑（假会话）', () => {
    function makeStyle(handler: (path: string, args: unknown[]) => unknown){
        const session = makeFakeSession(handler)
        let updates = 0
        const style = new SandboxedStaStyle('test-style', '测试样式', session, { onUpdate: () => updates++ })
        style.markReady()
        return { style, session, getUpdates: () => updates }
    }
    const drawPointsHandler = (path: string, args: unknown[]) => {
        if(path === 'staStyleHost.drawPoints')
            return (args[0] as StaPointInfo[]).map(customPointIntr)
        throw new Error('unexpected: ' + path)
    }

    it('未命中：当帧 default 兜底并发起一次批量请求；到达后命中自定义录制', async () => {
        const { style, session, getUpdates } = makeStyle(drawPointsHandler)
        const rec1 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec1, frame())
        style.drawPoint(mkPointInfo(2), rec1, frame())
        //未命中：default 兜底（十字，无 #123456）
        expect(JSON.stringify(rec1.instructions)).not.toContain('#123456')
        expect(rec1.instructions.length).toBeGreaterThan(0)
        await flush()
        //两个点合并为一次批量 invoke
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(1)
        expect((session.calls[0].args[0] as unknown[]).length).toBe(2)
        expect(getUpdates()).toBe(1)
        expect(style.recVersion).toBe(1)
        //到达后命中：写入自定义录制
        const rec2 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec2, frame())
        expect(rec2.instructions).toEqual(customPointIntr(mkPointInfo(1)))
    })

    it('stamp 变化（点位移）使缓存失效并重新请求', async () => {
        const { style, session } = makeStyle(drawPointsHandler)
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        style.drawPoint(mkPointInfo(1, 9, 9), new StaCanvasRecorder(), frame())
        await flush()
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(2)
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1, 9, 9), rec, frame())
        expect(rec.instructions).toEqual(customPointIntr(mkPointInfo(1, 9, 9)))
    })

    it('invoke 失败 → errored：之后恒走 default 且不再请求；errorMessage 记录', async () => {
        const { style, getUpdates } = makeStyle(() => { throw new Error('脚本炸了') })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        expect(style.state).toBe('errored')
        expect(style.errorMessage).toContain('脚本炸了')
        expect(getUpdates()).toBe(1) //errored 时也通知重绘（回退 default）
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        await flush()
        expect(JSON.stringify(rec.instructions)).not.toContain('#123456')
        expect(rec.instructions.length).toBeGreaterThan(0)
        expect(style.meta(mkPointInfo(1))).toEqual({}) //errored 回退 default meta
    })

    it('录制校验失败 → errored', async () => {
        const { style } = makeStyle(() => [[{ op: 'call', m: 'moveTo', args: [NaN, 0] }]])
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        expect(style.state).toBe('errored')
        expect(style.errorMessage).toContain('校验失败')
    })

    it('drawCluster：未命中 default 兜底；到达后五槽分别写入对应录制', async () => {
        const slots5 = () => ({
            carpet: [{ op: 'set', p: 'strokeStyle', v: '#111' }] as StaInstruction[],
            body: [{ op: 'set', p: 'strokeStyle', v: '#222' }] as StaInstruction[],
            core: [{ op: 'call', m: 'fill' }] as StaInstruction[],
            linkMark: [{ op: 'call', m: 'stroke' }] as StaInstruction[],
            top: [{ op: 'call', m: 'fillRect', args: [0, 0, 1, 1] }] as StaInstruction[],
        })
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawClusters')
                return (args[0] as unknown[]).map(slots5)
            throw new Error('unexpected: ' + path)
        })
        const info = mkClusterInfo([1, 2])
        const mkSlots = () => ({
            carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
            core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(),
            top: new StaCanvasRecorder()
        })
        const s1 = mkSlots()
        style.drawCluster(info, s1, frame())
        expect(s1.body.instructions.length).toBeGreaterThan(0) //default 兜底
        await flush()
        const s2 = mkSlots()
        style.drawCluster(info, s2, frame())
        expect(s2.carpet.instructions).toEqual(slots5().carpet)
        expect(s2.body.instructions).toEqual(slots5().body)
        expect(s2.core.instructions).toEqual(slots5().core)
        expect(s2.linkMark.instructions).toEqual(slots5().linkMark)
        expect(s2.top.instructions).toEqual(slots5().top)
    })

    it('meta 随录制同批 invoke 取值：到达前回空，到达后同步读缓存；info 变化使缓存失效', async () => {
        const { style, session } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            if(path === 'staStyleHost.styleMetas')
                return (args[0] as StaPointInfo[]).map(info => ({ hitRadius: info.id * 10 }))
            throw new Error('unexpected: ' + path)
        })
        const info1 = mkPointInfo(1)
        expect(style.meta(info1)).toEqual({}) //尚未请求
        style.drawPoint(info1, new StaCanvasRecorder(), frame())
        expect(style.meta(info1)).toEqual({}) //已请求未到达
        await flush()
        //meta 与录制同批一次往返
        expect(session.calls.filter(c => c.path === 'staStyleHost.styleMetas')).toHaveLength(1)
        expect(style.meta(info1)).toEqual({ hitRadius: 10 })
        //info 变化 → stamp 失配 → 回空，等待下一批到达
        const moved = mkPointInfo(1, 9, 9)
        expect(style.meta(moved)).toEqual({})
        style.drawPoint(moved, new StaCanvasRecorder(), frame())
        await flush()
        expect(style.meta(moved)).toEqual({ hitRadius: 10 })
    })

    it('drawCluster 的 meta 同样随录制到达（按团成员 key 缓存）', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawClusters')
                return (args[0] as unknown[]).map(() => ({ carpet: [], body: [], core: [], linkMark: [], top: [] }))
            if(path === 'staStyleHost.styleMetas')
                return (args[0] as { maxStaSize: number }[]).map(info => ({ omitPadding: info.maxStaSize * 30 }))
            throw new Error('unexpected: ' + path)
        })
        const info = mkClusterInfo([1, 2])
        const mkSlots = () => ({
            carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
            core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(),
            top: new StaCanvasRecorder()
        })
        expect(style.meta(info)).toEqual({})
        style.drawCluster(info, mkSlots(), frame())
        await flush()
        expect(style.meta(info)).toEqual({ omitPadding: 30 })
    })

    it('meta invoke 失败非致命：样式保持 ready，meta 回退空对象', async () => {
        const { style, getUpdates } = makeStyle((path) => {
            if(path === 'staStyleHost.drawPoints')
                return [customPointIntr(mkPointInfo(1))]
            throw new Error('meta 炸了')
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        expect(style.state).toBe('ready') //录制成功，不因 meta 失败降级
        expect(style.meta(mkPointInfo(1))).toEqual({})
        expect(getUpdates()).toBe(1)
    })

    it('meta 单份校验失败按单元回退空，其余单元正常', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            if(path === 'staStyleHost.styleMetas')
                return [{ hitRadius: 10 }, { hitRadius: NaN }]
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        style.drawPoint(mkPointInfo(2), new StaCanvasRecorder(), frame())
        await flush()
        expect(style.meta(mkPointInfo(1))).toEqual({ hitRadius: 10 })
        expect(style.meta(mkPointInfo(2))).toEqual({})
    })

    it('在途批次去重：在途期间同 stamp 的 miss 不重复积累，到达后无重复 invoke', async () => {
        let release!: () => void
        const { style, session } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return new Promise(res => { release = () => res((args[0] as StaPointInfo[]).map(customPointIntr)) })
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush() //invoke 发出并在途（release 前悬置）
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(1)
        //在途期间整帧重绘两次（模拟另一管线到达触发的重绘）：同 stamp miss 不重复积累
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        release()
        await flush()
        //无重复批次：drawPoints 仍只调用过一次
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(1)
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        expect(rec.instructions).toEqual(customPointIntr(mkPointInfo(1)))
    })

    it('双管线忙碌门控：先到达的批次不触发重绘，最后 settle 的批次重绘一次', async () => {
        let releasePts!: () => void, releaseCls!: () => void
        const { style, getUpdates } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return new Promise(res => { releasePts = () => res((args[0] as StaPointInfo[]).map(customPointIntr)) })
            if(path === 'staStyleHost.drawClusters')
                return new Promise(res => { releaseCls = () => res((args[0] as unknown[]).map(() => ({ carpet: [], body: [], core: [], linkMark: [], top: [] }))) })
            throw new Error('unexpected: ' + path)
        })
        const mkSlots = () => ({
            carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
            core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(),
            top: new StaCanvasRecorder()
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        style.drawCluster(mkClusterInfo([1, 2]), mkSlots(), frame())
        await flush() //两个 invoke 均在途
        releasePts() //points 先到达：clusters 在途 → 本次不重绘
        await flush()
        expect(getUpdates()).toBe(0)
        releaseCls() //clusters 到达：全部 settle → 重绘恰好一次
        await flush()
        expect(getUpdates()).toBe(1)
        expect(style.recVersion).toBe(2)
    })

    it('点级委托：return "default" 的单元命中后按 default 渲染', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => [{ op: 'defer' }])
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        const expected = new StaCanvasRecorder()
        defaultStaStyle.drawPoint(mkPointInfo(1), expected, frame())
        expect(rec.instructions).toEqual(expected.instructions)
        expect(style.state).toBe('ready')
    })

    it('单单元抛错按单元回退 default（非致命），其余单元正常命中自定义录制', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(info =>
                    info.id === 1 ? { $unitError: '炸' } : customPointIntr(info))
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        style.drawPoint(mkPointInfo(2), new StaCanvasRecorder(), frame())
        await flush()
        expect(style.state).toBe('ready') //不触发 errored 降级
        const rec1 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec1, frame())
        const expected = new StaCanvasRecorder()
        defaultStaStyle.drawPoint(mkPointInfo(1), expected, frame())
        expect(rec1.instructions).toEqual(expected.instructions) //抛错单元 → default
        const rec2 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(2), rec2, frame())
        expect(rec2.instructions).toEqual(customPointIntr(mkPointInfo(2))) //其余单元不受影响
    })

    const mkSlots5 = () => ({
        carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
        core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(),
        top: new StaCanvasRecorder()
    })
    it('团级槽位委托：defer 槽以 default 补画，自定义槽保持自定义内容', async () => {
        const customBody = [{ op: 'set', p: 'strokeStyle', v: '#123456' }, { op: 'call', m: 'stroke' }] as StaInstruction[]
        const { style } = makeStyle((path) => {
            if(path === 'staStyleHost.drawClusters')
                return [{ carpet: [{ op: 'defer' }], body: customBody, core: [{ op: 'defer' }], linkMark: [], top: [{ op: 'defer' }] }]
            throw new Error('unexpected: ' + path)
        })
        const info = mkClusterInfo([1, 2])
        style.drawCluster(info, mkSlots5(), frame())
        await flush()
        const s = mkSlots5()
        style.drawCluster(info, s, frame())
        const def = mkSlots5()
        defaultStaStyle.drawCluster(info, def, frame())
        expect(s.carpet.instructions).toEqual(def.carpet.instructions) //defer 槽 → default
        expect(s.core.instructions).toEqual(def.core.instructions)     //defer 槽 → default
        expect(s.body.instructions).toEqual(customBody)                //自定义槽不受影响
        expect(s.linkMark.instructions).toEqual([])                    //空槽归一为委托 default（非链接团 default 该槽为空）
        expect(s.top.instructions).toEqual(def.top.instructions)       //空槽归一为委托 default（top 含 default 运行方向箭头）
    })

    it('显式不画（none）：命中后渲染为空，与委托 default 区分', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(info =>
                    info.id === 1 ? [{ op: 'none' }] : customPointIntr(info))
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        style.drawPoint(mkPointInfo(2), new StaCanvasRecorder(), frame())
        await flush()
        const rec1 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec1, frame())
        expect(rec1.instructions).toEqual([]) //显式隐藏：不渲染 default
        const rec2 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(2), rec2, frame())
        expect(rec2.instructions).toEqual(customPointIntr(mkPointInfo(2)))
    })

    it('空录制（脚本一笔未画）归一为委托 default', async () => {
        const { style } = makeStyle((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => [])
            throw new Error('unexpected: ' + path)
        })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await flush()
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        const expected = new StaCanvasRecorder()
        defaultStaStyle.drawPoint(mkPointInfo(1), expected, frame())
        expect(rec.instructions).toEqual(expected.instructions) //空 ≠ 消失，而是默认渲染
    })

    it('团级单单元抛错：五槽全部回退 default，样式保持 ready', async () => {
        const { style } = makeStyle((path) => {
            if(path === 'staStyleHost.drawClusters')
                return [{ $unitError: '团画不了' }]
            throw new Error('unexpected: ' + path)
        })
        const info = mkClusterInfo([1, 2])
        style.drawCluster(info, mkSlots5(), frame())
        await flush()
        expect(style.state).toBe('ready')
        const s = mkSlots5()
        style.drawCluster(info, s, frame())
        const def = mkSlots5()
        defaultStaStyle.drawCluster(info, def, frame())
        expect(s.carpet.instructions).toEqual(def.carpet.instructions)
        expect(s.body.instructions).toEqual(def.body.instructions)
        expect(s.core.instructions).toEqual(def.core.instructions)
        expect(s.linkMark.instructions).toEqual(def.linkMark.instructions)
        expect(s.top.instructions).toEqual(def.top.instructions)
    })
})

/** 本地会话工厂：与 defaultSessionFactory 同一约定（工厂收到用户原始脚本，自行包 prelude/epilogue） */
function localSessionFactory(code: string, onFatal: (msg: string) => void): StaStyleSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try{
        const full = buildSandboxStyleCode(code)
        const fn = new Function('register', 'call', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
            (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
        done.catch(e => onFatal(e instanceof Error ? e.message : String(e)))
    }catch(e){
        onFatal(e instanceof Error ? e.message : String(e))
    }
    return {
        async invoke(path: string, ...args: unknown[]){
            const parts = path.split('.')
            let target: unknown = registered[parts[0]]
            for(let i = 1; i < parts.length; i++)
                target = (target as Record<string, unknown>)?.[parts[i]]
            if(typeof target !== 'function')
                throw new Error('未知路径: ' + path)
            return (target as (...a: unknown[]) => unknown)(...args)
        },
        terminate(){}
    }
}
const goodScript = `
register('staStyle', {
    id: 'chain-style',
    displayName: '链路样式',
    drawPoint(info, ctx){ ctx.fillStyle = '#123456'; ctx.fillRect(info.pos[0], info.pos[1], 4, 4) },
    drawCluster(info, layers){ layers.body.lineWidth = 3; layers.body.beginPath(); layers.body.stroke() }
})
`

describe('createSandboxedStaStyle 全链路（本地会话工厂 + 真实 prelude）', () => {
    it('握手成功：以派生 key 注册进注册表，drawPoint 经批量 invoke 后命中自定义录制', async () => {
        const style = await createSandboxedStaStyle(goodScript, 'res:1', { sessionFactory: localSessionFactory, onUpdate: () => {} })
        try{
            expect(style.id).toBe('res:1')
            expect(style.displayName).toBe('链路样式')
            expect(style.state).toBe('ready')
            expect(getStaStyle('res:1')).toBe(style)
            expect(listStaStyles().map(s => s.id)).toContain('res:1')
            const rec = new StaCanvasRecorder()
            style.drawPoint(mkPointInfo(1, 7, 8), rec, frame())
            await flush()
            const rec2 = new StaCanvasRecorder()
            style.drawPoint(mkPointInfo(1, 7, 8), rec2, frame())
            expect(rec2.instructions).toEqual([
                { op: 'set', p: 'fillStyle', v: '#123456' },
                { op: 'call', m: 'fillRect', args: [7, 8, 4, 4] }
            ])
            //脚本未提供 meta 方法：styleMetas 回退空对象，meta() 同步读缓存
            expect(style.meta(mkPointInfo(1, 7, 8))).toEqual({})
        }finally{
            unregisterStaStyle('res:1')
        }
    })
    it('握手读取 clusterZOrder：合法声明生效；非法值 warn 并按缺省；未声明为 undefined', async () => {
        const mkSession = (clusterZOrder: unknown): StaStyleSessionLike => ({
            invoke: (path: string) => Promise.resolve(path.endsWith('styleMeta') ? { id: 'x', clusterZOrder } : []),
            terminate(){}
        })
        const under = await createSandboxedStaStyle(goodScript, 'res:zu', { sessionFactory: () => mkSession('under'), onUpdate: () => {} })
        expect(under.clusterZOrder).toBe('under')
        unregisterStaStyle('res:zu')
        const none = await createSandboxedStaStyle(goodScript, 'res:zn', { sessionFactory: () => mkSession(undefined), onUpdate: () => {} })
        expect(none.clusterZOrder).toBeUndefined()
        unregisterStaStyle('res:zn')
        const bad = await createSandboxedStaStyle(goodScript, 'res:zb', { sessionFactory: () => mkSession('middle'), onUpdate: () => {} })
        expect(bad.clusterZOrder).toBeUndefined()
        unregisterStaStyle('res:zb')
    })
    it('invoke 负载可结构化克隆：响应式 pos/outline 不泄漏进 postMessage', async () => {
        const calls: { path: string, args: unknown[] }[] = []
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                calls.push({ path, args })
                if(path.endsWith('drawPoints'))
                    return Promise.resolve((args[0] as unknown[]).map(() => []))
                if(path.endsWith('drawClusters'))
                    return Promise.resolve((args[0] as unknown[]).map(() => ({ carpet: [], body: [], core: [], linkMark: [], top: [] })))
                return Promise.resolve({ id: 'x', displayName: 'x' })
            },
            terminate(){}
        }
        const style = await createSandboxedStaStyle(goodScript, 'res:1', {
            sessionFactory: () => session, onUpdate: () => {} })
        try{
            // 模拟 collectPointInfo/collectClusterInfo 从 pinia 存档带进来的响应式引用
            const ptInfo = mkPointInfo(1, 7, 8)
            ptInfo.pos = reactive([7, 8]) as [number, number]
            const clInfo = mkClusterInfo([2, 3])
            clInfo.pts.forEach(p => { p.pos = reactive(p.pos) as [number, number] })
            clInfo.outline = reactive(clInfo.outline.map(c => reactive(c))) as [number, number][]
            const recs = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
            style.drawPoint(ptInfo, new StaCanvasRecorder(), frame())
            style.drawCluster(clInfo, recs, frame())
            await flush()
            await flush()
            const dp = calls.find(c => c.path.endsWith('drawPoints'))
            const dc = calls.find(c => c.path.endsWith('drawClusters'))
            expect(dp).toBeTruthy()
            expect(dc).toBeTruthy()
            expect(() => structuredClone(dp!.args)).not.toThrow()
            expect(() => structuredClone(dc!.args)).not.toThrow()
            const strippedPt = (dp!.args[0] as { pos: unknown }[])[0]
            expect(isReactive(strippedPt.pos)).toBe(false)
            const strippedCl = (dc!.args[0] as { outline: unknown, pts: { pos: unknown }[] }[])[0]
            expect(isReactive(strippedCl.outline)).toBe(false)
            expect(isReactive(strippedCl.pts[0].pos)).toBe(false)
        }finally{
            unregisterStaStyle('res:1')
        }
    })
    it('active 点与含 active 成员的团：default 兜底但不积累录制请求', async () => {
        const calls: string[] = []
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                calls.push(path)
                if(path.endsWith('drawPoints'))
                    return Promise.resolve((args[0] as unknown[]).map(() => []))
                if(path.endsWith('drawClusters'))
                    return Promise.resolve((args[0] as unknown[]).map(() => ({ carpet: [], body: [], core: [], linkMark: [], top: [] })))
                return Promise.resolve({ id: 'x', displayName: 'x' })
            },
            terminate(){}
        }
        const style = await createSandboxedStaStyle(goodScript, 'res:1', {
            sessionFactory: () => session, onUpdate: () => {} })
        try{
            const activePt = { ...mkPointInfo(1, 7, 8), active: true }
            style.drawPoint(activePt, new StaCanvasRecorder(), frame())
            const clusterWithActive = mkClusterInfo([2, 3])
            clusterWithActive.pts[0] = { ...clusterWithActive.pts[0], active: true }
            const recs = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
            style.drawCluster(clusterWithActive, recs, frame())
            await flush()
            await flush()
            // active 高频路径不积累请求（否则拖动中会连发"到达→重绘→签名变→再请求"）
            expect(calls.filter(p => p.endsWith('drawPoints')).length).toBe(0)
            expect(calls.filter(p => p.endsWith('drawClusters')).length).toBe(0)
            // 非 active 的签名变化仍正常积累请求
            style.drawPoint(mkPointInfo(4, 1, 1), new StaCanvasRecorder(), frame())
            await flush()
            await flush()
            expect(calls.filter(p => p.endsWith('drawPoints')).length).toBe(1)
        }finally{
            unregisterStaStyle('res:1')
        }
    })
    it('握手失败（未注册 staStyle）：reject 且不注册', async () => {
        await expect(createSandboxedStaStyle('var x = 1;', 'res:x', { sessionFactory: localSessionFactory, onUpdate: () => {} }))
            .rejects.toThrow()
    })
    it('拒绝注册与 default 相同的 id', () => {
        const style = new SandboxedStaStyle('default', '伪默认', makeFakeSession(() => { throw new Error('unexpected') }), { onUpdate: () => {} })
        registerStaStyle(style)
        expect(getStaStyle('default').displayName).not.toBe('伪默认')
    })
    it('未知 id 回退 default', () => {
        expect(getStaStyle('not-exists').id).toBe('default')
    })
})

describe('recordStaStyleSamples（预览缩略图的一次性录制）', () => {
    it('返回逐点/逐团录制，不进注册表', async () => {
        const rec = await recordStaStyleSamples(
            goodScript,
            [mkPointInfo(1, 7, 8)],
            [mkClusterInfo([2, 3])],
            frame(),
            { sessionFactory: localSessionFactory })
        expect(rec.points.length).toBe(1)
        expect(rec.points[0]).toEqual([
            { op: 'set', p: 'fillStyle', v: '#123456' },
            { op: 'call', m: 'fillRect', args: [7, 8, 4, 4] }
        ])
        expect(rec.clusters.length).toBe(1)
        expect(rec.clusters[0].body).toEqual([
            { op: 'set', p: 'lineWidth', v: 3 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'stroke' }
        ])
        // 一次性录制不触碰注册表
        expect(getStaStyle('res:preview').id).toBe('default')
    })
    it('透出脚本声明的 clusterZOrder（供画廊按声明顺序回放）', async () => {
        const rec = await recordStaStyleSamples(
            `register('staStyle', { id: 'z', clusterZOrder: 'under',
                drawPoint(i, c){ c.fillRect(i.pos[0], i.pos[1], 1, 1) },
                drawCluster(i, l){} })`,
            [mkPointInfo(1, 7, 8)], [mkClusterInfo([2, 3])], frame(), { sessionFactory: localSessionFactory })
        expect(rec.clusterZOrder).toBe('under')
    })
    it('脚本未注册 staStyle 时抛错', async () => {
        await expect(recordStaStyleSamples('var x = 1;', [], [], frame(), { sessionFactory: localSessionFactory }))
            .rejects.toThrow()
    })
    it('返回结构非法时抛错（缺份数）', async () => {
        const badFactory = (): StaStyleSessionLike => ({
            invoke: (path: string) => Promise.resolve(path.endsWith('styleMeta') ? { id: 'x' } : []),
            terminate(){}
        })
        await expect(recordStaStyleSamples('', [mkPointInfo(1)], [], frame(), { sessionFactory: badFactory }))
            .rejects.toThrow('drawPoints 返回结构非法')
    })
    it('defer/单单元抛错的样例以 default 录制替换（与运行时渲染一致）', async () => {
        const partialScript = `
register('staStyle', {
    id: 'partial',
    drawPoint(info, ctx){
        if(info.id === 1) return 'default'
        if(info.id === 2) throw new Error('画不了')
        if(info.id === 4) return 'none'
        ctx.fillStyle = '#123456'; ctx.fillRect(info.pos[0], info.pos[1], 4, 4)
    },
    drawCluster(info, layers){
        layers.carpet.deferToDefault()
        layers.body.lineWidth = 3; layers.body.beginPath(); layers.body.stroke()
    }
})
`
        const pt1 = mkPointInfo(1, 7, 8), pt2 = mkPointInfo(2, 1, 1), pt3 = mkPointInfo(3, 2, 2), pt4 = mkPointInfo(4, 3, 3)
        const clInfo = mkClusterInfo([5, 6])
        const rec = await recordStaStyleSamples(partialScript, [pt1, pt2, pt3, pt4], [clInfo], frame(),
            { sessionFactory: localSessionFactory })
        //defer / 抛错的点 → default 录制；正常点 → 自定义录制；none → 原样透传（渲染为空）
        const defRec = (info: StaPointInfo) => {
            const r = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(info, r, frame())
            return r.instructions
        }
        expect(rec.points[0]).toEqual(defRec(pt1))
        expect(rec.points[1]).toEqual(defRec(pt2))
        expect(rec.points[2]).toEqual([
            { op: 'set', p: 'fillStyle', v: '#123456' },
            { op: 'call', m: 'fillRect', args: [2, 2, 4, 4] }
        ])
        expect(rec.points[3]).toEqual([{ op: 'none' }])
        //defer 槽 → default 录制；自定义槽保持
        const defSlots = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
        defaultStaStyle.drawCluster(clInfo, defSlots, frame())
        expect(rec.clusters[0].carpet).toEqual(defSlots.carpet.instructions)
        expect(rec.clusters[0].body).toEqual([
            { op: 'set', p: 'lineWidth', v: 3 },
            { op: 'call', m: 'beginPath' },
            { op: 'call', m: 'stroke' }
        ])
    })
})

describe('沙箱样式接入团级渲染管线（config.staStyleChain + recVersion 触发重录）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    it('录制到达后 recVersion 并入指纹：团级录制由 default 兜底切换为自定义内容', async () => {
        const style = new SandboxedStaStyle('int-style', '集成样式', makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawClusters')
                return (args[0] as unknown[]).map(() => ({
                    carpet: [], core: [], linkMark: [], top: [],
                    body: [{ op: 'set', p: 'strokeStyle', v: '#123456' }, { op: 'call', m: 'stroke' }] as StaInstruction[]
                }))
            throw new Error('unexpected: ' + path)
        }), { onUpdate: () => {} })
        style.markReady()
        registerStaStyle(style)
        useSaveStore().save = createEmptySave({
            points: [ { ...createPoint(1), pos: [0, 0] as [number, number] }, { ...createPoint(2), pos: [10, 0] as [number, number] } ],
            lines: [ createLine([1, 2]) ]
        })
        useConfigStore().config.staStyleChain = ['int-style']
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        const noopCtx = {
            save(){}, restore(){}, beginPath(){}, closePath(){}, moveTo(){}, lineTo(){},
            arc(){}, fill(){}, stroke(){}, strokeRect(){}, fillRect(){}, setLineDash(){},
            lineJoin: '', lineCap: '', lineWidth: 0, strokeStyle: '', fillStyle: '', globalAlpha: 1
        } as unknown as CvsContext
        worker.renderClusters(noopCtx, data, 'body')
        //未到达：default 兜底内容（含 exchange 色描边）
        expect(JSON.stringify(data[0].rec?.body)).toContain('exchange')
        await flush()
        //到达：recVersion 变化并入指纹 → 重录为自定义内容
        worker.renderClusters(noopCtx, data, 'body')
        expect(JSON.stringify(data[0].rec?.body)).toContain('#123456')
        expect(JSON.stringify(data[0].rec?.body)).not.toContain('exchange')
        unregisterStaStyle('int-style')
    })
    it('录制到达的重绘门控：拖动/框选进行中不触发主画布重绘', () => {
        const envStore = useEnvStore()
        let renders = 0
        envStore.rerenderNonEditing = () => { renders++ }
        envStore.movingPoint = true
        staStyleUpdateRerender()
        expect(renders).toBe(0)
        envStore.movingPoint = false
        staStyleUpdateRerender()
        expect(renders).toBe(1)
    })
})

describe('切线方向（tangent）送入沙箱（文档第 3 节"切线方向的签名影响"）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    const withTangent = (id: number, t: { prev?: [number, number], next?: [number, number] } | undefined): StaPointInfo => ({
        ...mkPointInfo(id),
        relatedLines: [{
            id: 5, type: 0, locked: false, tangent: t,
            color: { base: '#123456', ref: { $colorRef: 'line', lineId: 5 } }
        }]
    })
    const tangentStyle = (session: StaStyleSessionLike) => {
        const style = new SandboxedStaStyle('tg-style', '切线', session, { onUpdate: () => {} })
        style.markReady()
        return style
    }

    it('tangent 摊平为纯数据进入 invoke payload（非 getter，可结构化克隆）', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        style.drawPoint(withTangent(1, { next: [1, 0] }), new StaCanvasRecorder(), frame())
        await flush()
        const payload = (session.calls.find(c => c.path === 'staStyleHost.drawPoints')!.args[0] as {
            relatedLines: { tangent?: { prev?: number[], next?: number[] } }[]
        }[])[0]
        expect(payload.relatedLines[0].tangent).toEqual({ next: [1, 0] })
        expect(() => structuredClone(payload)).not.toThrow()
    })

    it('relatedLines[].runningDir 进入 invoke payload 与点级 stamp', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const info = withTangent(1, { next: [1, 0] })
        info.relatedLines[0].runningDir = ControlPointRunningDir.forward
        style.drawPoint(info, new StaCanvasRecorder(), frame())
        await flush()
        const calls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        expect((calls()[0].args[0] as StaPointInfo[])[0].relatedLines[0].runningDir).toBe(ControlPointRunningDir.forward)
        style.drawPoint({
            ...info,
            relatedLines: [{ ...info.relatedLines[0], runningDir: ControlPointRunningDir.reverse }]
        }, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(2)
    })

    it('relatedLines[].staNumber 与 nameShort 进入 invoke payload 与点级 stamp', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const info = withTangent(1, { next: [1, 0] })
        info.relatedLines[0].staNumber = '01'
        info.relatedLines[0].nameShort = '1'
        style.drawPoint(info, new StaCanvasRecorder(), frame())
        await flush()
        const calls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        const payload = (calls()[0].args[0] as StaPointInfo[])[0]
        expect(payload.relatedLines[0].staNumber).toBe('01')
        expect(payload.relatedLines[0].nameShort).toBe('1')
        style.drawPoint({
            ...info,
            relatedLines: [{ ...info.relatedLines[0], staNumber: '02', nameShort: '2' }]
        }, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(2)
    })

    it('info.name 与 info.nameS 进入 invoke payload 与点级 stamp', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const info: StaPointInfo = { ...withTangent(1, { next: [1, 0] }), name: '车站甲', nameS: 'Sub' }
        style.drawPoint(info, new StaCanvasRecorder(), frame())
        await flush()
        const calls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        const payload = (calls()[0].args[0] as StaPointInfo[])[0]
        expect(payload.name).toBe('车站甲')
        expect(payload.nameS).toBe('Sub')
        expect(() => structuredClone(payload)).not.toThrow()
        //站名变化 → stamp 失配 → 重录
        style.drawPoint({ ...info, name: '车站乙' }, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(2)
        //副站名变化同样重录
        style.drawPoint({ ...info, nameS: 'Sub2' }, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(3)
    })

    it('info.inCluster 进入 invoke payload 与点级 stamp', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const info: StaPointInfo = { ...withTangent(1, { next: [1, 0] }), inCluster: true }
        style.drawPoint(info, new StaCanvasRecorder(), frame())
        await flush()
        const calls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        const payload = (calls()[0].args[0] as StaPointInfo[])[0]
        expect(payload.inCluster).toBe(true)
        expect(() => structuredClone(payload)).not.toThrow()
        //inCluster 变化 → stamp 失配 → 重录
        const notClustered: StaPointInfo = { ...info, inCluster: undefined }
        style.drawPoint(notClustered, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(2)
        //inCluster 不变 → 命中缓存，不再请求
        style.drawPoint(notClustered, new StaCanvasRecorder(), frame())
        await flush()
        expect(calls()).toHaveLength(2)
    })

    it('collectPointInfo：聚团成员 inCluster 为 true，远距未聚团点为 false', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] },
                { ...createPoint(3), pos: [100, 100] as [number, number] },
            ]
        })
        const pt1 = saveStore.getPtById(1)!
        const pt2 = saveStore.getPtById(2)!
        const pt3 = saveStore.getPtById(3)!
        expect(collectPointInfo(pt1).inCluster).toBe(true)
        expect(collectPointInfo(pt2).inCluster).toBe(true)
        expect(collectPointInfo(pt3).inCluster).toBeUndefined()
    })

    it('collectPointInfo：非 dot 点链接端点 inLinkCluster 为 true，dot 端点/普通点为 false；原位 push 后缓存失效', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [500, 0] as [number, number] },
                { ...createPoint(3), pos: [0, 500] as [number, number] },
                { ...createPoint(4), pos: [500, 500] as [number, number] },
                { ...createPoint(5), pos: [250, 250] as [number, number] },
            ],
            pointLinks: [
                { pts: [1, 2], type: ControlPointLinkType.fat },
                { pts: [3, 4], type: ControlPointLinkType.cluster },
                { pts: [4, 5], type: ControlPointLinkType.dot },
            ]
        })
        const info = (id: number) => collectPointInfo(saveStore.getPtById(id)!)
        //fat 与 cluster 型链接端点都被涂成团样式（伪集群/链接团）
        expect(info(1).inLinkCluster).toBe(true)
        expect(info(2).inLinkCluster).toBe(true)
        expect(info(3).inLinkCluster).toBe(true)
        expect(info(4).inLinkCluster).toBe(true)
        //dot 端点保持原色，不算团级渲染单元
        expect(info(5).inLinkCluster).toBeUndefined()
        //pointLinks 原位 push（引用不变）后缓存必须失效
        saveStore.save.pointLinks!.push({ pts: [2, 5], type: ControlPointLinkType.thin })
        expect(info(5).inLinkCluster).toBe(true)
    })

    it('palette 含主/副站名字体（nameFont/nameSubFont，随 frame 进入 invoke payload）', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        style.drawPoint(withTangent(1, { next: [1, 0] }), new StaCanvasRecorder(), frame())
        await flush()
        const f = session.calls.find(c => c.path === 'staStyleHost.drawPoints')!.args[1] as StaRenderFrameContext
        expect(f.palette.nameFont).toEqual({
            fontSize: 26, font: '', weight: '', style: '', color: '#000000'
        })
        expect(f.palette.nameSubFont).toEqual({
            fontSize: 18, font: '', weight: '', style: '', color: '#888888'
        })
    })

    it('tangent 进入点级 stamp：切线变化（邻点移动）使缓存失效重录，不变则命中', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const drawPointsCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        style.drawPoint(withTangent(1, { prev: [-1, 0], next: [1, 0] }), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(1)
        //同位置同线路、仅切线变化 → stamp 失配 → 重新请求
        style.drawPoint(withTangent(1, { prev: [-1, 0], next: [0, 1] }), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
        //切线不变 → 命中缓存，不再请求
        style.drawPoint(withTangent(1, { prev: [-1, 0], next: [0, 1] }), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
        //tangent 消失（线路端点化）同样使 stamp 失配
        style.drawPoint(withTangent(1, undefined), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(3)
    })

    it('collectPointInfo：tangent 为指向邻点的单位方向；端点缺侧；同点多线各自正确', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
                { ...createPoint(3), pos: [10, 10] as [number, number] },
            ],
            lines: [
                createLine([1, 2, 3]), //id 1
                createLine([2, 3]),    //id 2
            ]
        })
        const info2 = collectPointInfo(saveStore.getPtById(2)!)
        const tA = info2.relatedLines.find(l => l.id === 1)!.tangent
        expect(tA?.prev).toEqual([-1, 0])
        expect(tA?.next).toEqual([0, 1])
        //线路 2 上 pt2 是端点：prev 缺省
        const tB = info2.relatedLines.find(l => l.id === 2)!.tangent
        expect(tB?.prev).toBeUndefined()
        expect(tB?.next).toEqual([0, 1])
        //线路端点 pt1：仅 next
        const info1 = collectPointInfo(saveStore.getPtById(1)!)
        expect(info1.relatedLines[0].tangent).toEqual({ next: [1, 0] })
    })

    it('tangent 取渲染路径（formal 衍生拐点）方向，而非控制点弦方向', () => {
        const saveStore = useSaveStore()
        // A(0,0) → B(30,10) 均为 vertical：弦方向约 (0.949, 0.316)，
        // 但渲染折线先按 justify 规则走出衍生拐点，离开 A 的方向不是弦方向
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [30, 10] as [number, number] },
            ],
            lines: [createLine([1, 2])]
        })
        const line = saveStore.save!.lines[0]
        const formalPts = formalize(saveStore.getPtsByIds(line.pts))
        //该用例必须确实产生衍生拐点（否则渲染方向与弦方向一致，测不出差异）
        expect(formalPts.length).toBeGreaterThan(2)
        const nextVertex = formalPts[1].pos
        const vLen = Math.hypot(nextVertex[0], nextVertex[1])
        const info = collectPointInfo(saveStore.getPtById(1)!)
        const t = info.relatedLines[0].tangent
        expect(t?.prev).toBeUndefined()
        expect(t?.next?.[0]).toBeCloseTo(nextVertex[0] / vLen, 10)
        expect(t?.next?.[1]).toBeCloseTo(nextVertex[1] / vLen, 10)
        //与控制点弦方向明显不同（锁定"渲染路径方向"语义）
        const chordLen = Math.hypot(30, 10)
        const deviation = Math.hypot(t!.next![0] - 30 / chordLen, t!.next![1] - 10 / chordLen)
        expect(deviation).toBeGreaterThan(0.1)
    })

    it('邻点 dir/free 变化（位置不变）也改变切线方向，经 stamp 失效重录', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = tangentStyle(session)
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [30, 10] as [number, number] },
                { ...createPoint(3), pos: [60, 40] as [number, number] },
            ],
            lines: [createLine([1, 2, 3])]
        })
        const drawPointsCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        const pt2 = saveStore.getPtById(2)!
        style.drawPoint(collectPointInfo(pt2), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(1)
        //邻点 pt3 仅改变 dir（位置不动）：formal 路径变化 → 切线变化 → stamp 失配重录
        saveStore.getPtById(3)!.dir = pt2.dir === 0 ? 1 : 0
        style.drawPoint(collectPointInfo(pt2), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
    })

    it('环线闭合点两侧都有切线方向（prev 绕回尾部段）', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
                { ...createPoint(3), pos: [0, 10] as [number, number] },
            ],
            lines: [createLine([1, 2, 3, 1])] //环线：pts[0] === pts[last]
        })
        const info = collectPointInfo(saveStore.getPtById(1)!)
        const t = info.relatedLines[0].tangent
        expect(t?.next).toEqual([1, 0]) //头部段 → pt2
        //尾部段 ← pt3（垂直段）；修复前 prev 缺失（被误判为线路端点）
        expect(t?.prev).toEqual([0, 1])
        //非闭合点不受影响
        const info2 = collectPointInfo(saveStore.getPtById(2)!)
        expect(info2.relatedLines[0].tangent?.prev).toEqual([-1, 0])
    })
})

describe('站名位置 nameP 与站名法向 nameNormal（文档第 3 节 StaPointInfo）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    /** 单线 pts 依次相连；nameP 挂在第一个点上 */
    const setupLineSave = (pts: [number, number][], nameP?: [number, number]) => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: pts.map((pos, i) => ({
                ...createPoint(i + 1), pos,
                ...(i === 0 && nameP ? { nameP } : {})
            })),
            lines: [createLine(pts.map((_, i) => i + 1))]
        })
        return saveStore
    }
    /** 分量级断言，避开 -0/+0 与浮点尾差 */
    const expectNormal = (info: StaPointInfo, x: number, y: number) => {
        expect(info.nameNormal?.[0]).toBeCloseTo(x, 10)
        expect(info.nameNormal?.[1]).toBeCloseTo(y, 10)
    }

    it('nameP 原样进入 info；未设置时 nameP/nameNormal 均缺省', () => {
        const saveStore = setupLineSave([[0, 0], [10, 0]], [20, 5])
        expect(collectPointInfo(saveStore.getPtById(1)!).nameP).toEqual([20, 5])
        const info2 = collectPointInfo(saveStore.getPtById(2)!)
        expect(info2.nameP).toBeUndefined()
        expect(info2.nameNormal).toBeUndefined()
    })

    it('nameNormal：nameP 归一化后吸附到最近的垂直于线路方向（线路向右、[2,3] → [0,1]）', () => {
        const saveStore = setupLineSave([[0, 0], [10, 0]], [2, 3])
        expectNormal(collectPointInfo(saveStore.getPtById(1)!), 0, 1)
        //反侧取反
        saveStore.getPtById(1)!.nameP = [2, -3]
        expectNormal(collectPointInfo(saveStore.getPtById(1)!), 0, -1)
        //垂直线路：nameP [3,2] → [1,0]
        const saveStore2 = setupLineSave([[0, 0], [0, 10]], [3, 2])
        expectNormal(collectPointInfo(saveStore2.getPtById(1)!), 1, 0)
    })

    it('nameNormal：拐角点在 prev/next 两侧的垂直候选中取点积最大者', () => {
        //pt2 处 prev=[-1,0]、next=[0,1]；nameP [-2,3] 归一化 ≈ [-0.55,0.83]，
        //prev 侧候选 [0,±1]（点积 ±0.83），next 侧候选 [±1,0]（点积 ∓0.55）→ [0,1]
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number], nameP: [-2, 3] as [number, number] },
                { ...createPoint(3), pos: [10, 10] as [number, number] },
            ],
            lines: [createLine([1, 2, 3])]
        })
        expectNormal(collectPointInfo(saveStore.getPtById(2)!), 0, 1)
    })

    it('nameNormal：族内主线（无 parent）优先于支线决定线路方向', () => {
        const saveStore = useSaveStore()
        const main = createLine([1, 2])                     //横向主线
        const branch = createLine([1, 3], { parent: main.id }) //纵向支线
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number], nameP: [2, 3] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
                { ...createPoint(3), pos: [0, 10] as [number, number] },
            ],
            //支线在前：若按 relatedLines 顺序取首条会得 [1,0]，主线优先应得 [0,1]
            lines: [branch, main]
        })
        expectNormal(collectPointInfo(saveStore.getPtById(1)!), 0, 1)
    })

    it('nameNormal：nameP 零向量或点不在任何线路上时缺省', () => {
        const saveStore = setupLineSave([[0, 0], [10, 0]], [0, 0])
        expect(collectPointInfo(saveStore.getPtById(1)!).nameNormal).toBeUndefined()
        //孤立点：有 nameP 但无 relatedLines
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number], nameP: [2, 3] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
                { ...createPoint(3), pos: [20, 0] as [number, number] },
            ],
            lines: [createLine([2, 3])]
        })
        const info = collectPointInfo(saveStore.getPtById(1)!)
        expect(info.nameP).toEqual([2, 3])
        expect(info.nameNormal).toBeUndefined()
    })

    it('nameP/nameNormal 摊平为纯数据进入 invoke payload；nameP 变化使 stamp 失配重录', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = new SandboxedStaStyle('np-style', '站名位置', session, { onUpdate: () => {} })
        style.markReady()
        const saveStore = setupLineSave([[0, 0], [10, 0]], [2, 3])
        const drawPointsCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        style.drawPoint(collectPointInfo(saveStore.getPtById(1)!), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(1)
        const payload = (drawPointsCalls()[0].args[0] as { nameP?: number[], nameNormal?: number[] }[])[0]
        expect(payload.nameP).toEqual([2, 3])
        expect(payload.nameNormal?.[0]).toBeCloseTo(0, 10)
        expect(payload.nameNormal?.[1]).toBeCloseTo(1, 10)
        expect(() => structuredClone(payload)).not.toThrow()
        //仅 nameP 变化 → stamp 失配 → 重新请求
        saveStore.getPtById(1)!.nameP = [2, -3]
        style.drawPoint(collectPointInfo(saveStore.getPtById(1)!), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
        //nameP 不变 → 命中缓存，不再请求
        style.drawPoint(collectPointInfo(saveStore.getPtById(1)!), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
    })

    it('relatedLines 携带线宽倍率 width；palette 含线路基准宽 lineWidth（= config.lineWidth）', () => {
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
            ],
            lines: [createLine([1, 2], { width: 2 })]
        })
        const info = collectPointInfo(saveStore.getPtById(1)!)
        expect(info.relatedLines[0].width).toBe(2)
        //未设 width 的线路缺省（消费端按 || 1 处理，同 lineCvsWorker）
        saveStore.save!.lines[0].width = undefined
        expect(collectPointInfo(saveStore.getPtById(1)!).relatedLines[0].width).toBeUndefined()
        expect(getStaPalette().lineWidth).toBe(useConfigStore().config.lineWidth)
    })

    it('width 摊平进 invoke payload，线宽倍率变化使 stamp 失配重录', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(customPointIntr)
            throw new Error('unexpected: ' + path)
        })
        const style = new SandboxedStaStyle('lw-style', '线宽', session, { onUpdate: () => {} })
        style.markReady()
        const saveStore = useSaveStore()
        saveStore.save = createEmptySave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [10, 0] as [number, number] },
            ],
            lines: [createLine([1, 2], { width: 2 })]
        })
        const drawPointsCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints')
        style.drawPoint(collectPointInfo(saveStore.getPtById(1)!), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(1)
        const payload = (drawPointsCalls()[0].args[0] as { relatedLines: { width?: number }[] }[])[0]
        expect(payload.relatedLines[0].width).toBe(2)
        //仅线宽倍率变化 → stamp 失配 → 重新请求
        saveStore.save!.lines[0].width = 3
        style.drawPoint(collectPointInfo(saveStore.getPtById(1)!), new StaCanvasRecorder(), frame())
        await flush()
        expect(drawPointsCalls()).toHaveLength(2)
    })
})

describe('pointLink 绘制管线（staStyleHost.drawLinks，2026-10-23）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    const mkStyle = (session: StaStyleSessionLike) => {
        const style = new SandboxedStaStyle('link-style', '链接样式', session, { onUpdate: () => {} })
        style.markReady()
        return style
    }
    const linkBodyIntr = (info: StaLinkInfo): StaInstruction[] => [
        { op: 'set', p: 'strokeStyle', v: '#123456' },
        { op: 'call', m: 'strokeRect', args: [info.pts[0][0], info.pts[0][1], 4, 4] }
    ]

    it('未命中 default 兜底并积累批量请求；到达后命中按槽回放（defer 槽 default 补画、none 槽为空）', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawLinks')
                return (args[0] as StaLinkInfo[]).map(info => ({
                    carpet: [{ op: 'defer' }],
                    body: linkBodyIntr(info),
                    core: [{ op: 'none' }]
                }))
            throw new Error('unexpected: ' + path)
        })
        const style = mkStyle(session)
        const drawLinksCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawLinks')
        const info = mkLinkInfo([1, 2], ControlPointLinkType.fat)
        const slots1 = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder() }
        style.drawLink(info, slots1, frame())
        await flush()
        //未命中：一次批量请求 + default 兜底（三槽都有 default fat 内容）
        expect(drawLinksCalls()).toHaveLength(1)
        expect(slots1.body.instructions.length).toBeGreaterThan(0)
        expect(slots1.carpet.instructions.length).toBeGreaterThan(0)
        //到达后同 info 再画：命中缓存不再请求；body 自定义回放、carpet defer→default 补画、core none→跳过
        const slots2 = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder() }
        style.drawLink(info, slots2, frame())
        await flush()
        expect(drawLinksCalls()).toHaveLength(1)
        expect(slots2.body.instructions).toEqual(linkBodyIntr(info))
        expect(slots2.carpet.instructions.length).toBeGreaterThan(0)
        expect(slots2.core.instructions).toEqual([])
    })

    it('端点移动 → stamp 失配重录；active 链接当帧 default 且不积累请求', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawLinks')
                return (args[0] as StaLinkInfo[]).map(info => ({
                    carpet: [{ op: 'defer' }], body: linkBodyIntr(info), core: [{ op: 'defer' }]
                }))
            throw new Error('unexpected: ' + path)
        })
        const style = mkStyle(session)
        const drawLinksCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawLinks')
        const info = mkLinkInfo([1, 2])
        const slots = () => ({ carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder() })
        style.drawLink(info, slots(), frame())
        await flush()
        expect(drawLinksCalls()).toHaveLength(1)
        //端点移动 → 失配 → 重新请求
        style.drawLink({ ...info, pts: [[5, 0], [100, 0]] }, slots(), frame())
        await flush()
        expect(drawLinksCalls()).toHaveLength(2)
        //active（拖动中）→ default 兜底，不积累请求
        style.drawLink({ ...info, active: true }, slots(), frame())
        await flush()
        expect(drawLinksCalls()).toHaveLength(2)
    })

    it('StaLinkInfo 字段（type/pts/sizeRatio/staEnds/endIds）进入 invoke payload 且可结构化克隆', async () => {
        const session = makeFakeSession((path, args) => {
            if(path === 'staStyleHost.drawLinks')
                return (args[0] as StaLinkInfo[]).map(info => ({
                    carpet: [{ op: 'defer' }], body: linkBodyIntr(info), core: [{ op: 'defer' }]
                }))
            throw new Error('unexpected: ' + path)
        })
        const style = mkStyle(session)
        const info: StaLinkInfo = {
            ...mkLinkInfo([3, 4], ControlPointLinkType.dotCover),
            sizeRatio: 2, staEnds: [true, false], endSizes: [2, 1]
        }
        style.drawLink(info, { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder() }, frame())
        await flush()
        const payload = session.calls.find(c => c.path === 'staStyleHost.drawLinks')!.args[0] as StaLinkInfo[]
        expect(payload[0].type).toBe(ControlPointLinkType.dotCover)
        expect(payload[0].sizeRatio).toBe(2)
        expect(payload[0].staEnds).toEqual([true, false])
        expect(payload[0].endSizes).toEqual([2, 1])
        expect(payload[0].endIds).toEqual([3, 4])
        expect(payload[0].pts).toEqual([[0, 0], [100, 0]])
        expect(() => structuredClone(payload)).not.toThrow()
    })
})


describe('whenRecordingsSettled（导出前等待录制排空）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    const drawPointsHandler = (path: string, args: unknown[]) => {
        if(path === 'staStyleHost.drawPoints')
            return (args[0] as StaPointInfo[]).map(customPointIntr)
        throw new Error('unexpected: ' + path)
    }
    function makeStyle(handler: (path: string, args: unknown[]) => unknown){
        const style = new SandboxedStaStyle('test-style', '测试样式', makeFakeSession(handler), { onUpdate: () => {} })
        style.markReady()
        return style
    }

    it('无录制工作时立即 resolve', async () => {
        const style = makeStyle(drawPointsHandler)
        expect(style.hasPendingRecordings()).toBe(false)
        await style.whenRecordingsSettled()
    })

    it('miss 积累后在批次到达时 resolve，之后同签名帧命中缓存', async () => {
        const style = makeStyle(drawPointsHandler)
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        expect(style.hasPendingRecordings()).toBe(true)
        let settled = false
        const p = style.whenRecordingsSettled().then(() => { settled = true })
        await flush()
        await p
        expect(settled).toBe(true)
        expect(style.hasPendingRecordings()).toBe(false)
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        expect(rec.instructions).toEqual(customPointIntr(mkPointInfo(1)))
    })

    it('invoke 失败（errored）时放行不悬挂，并清空待录', async () => {
        const style = makeStyle(() => { throw new Error('脚本炸了') })
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        expect(style.hasPendingRecordings()).toBe(true)
        let settled = false
        const p = style.whenRecordingsSettled().then(() => { settled = true })
        await flush()
        await p
        expect(settled).toBe(true)
        expect(style.state).toBe('errored')
        expect(style.hasPendingRecordings()).toBe(false)
    })

    it('exporting 属于帧签名：编辑器帧缓存对导出帧失效，settle 后导出帧命中自定义录制', async () => {
        const style = makeStyle(drawPointsHandler)
        //编辑器帧（exporting:false）填充缓存
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await style.whenRecordingsSettled()
        const editRec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), editRec, frame())
        expect(editRec.instructions).toEqual(customPointIntr(mkPointInfo(1)))
        //导出帧（exporting:true）签名失配：当帧 default 兜底并积累新请求
        const exportFrame: StaRenderFrameContext = { ...frame(), exporting: true }
        const firstExportRec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), firstExportRec, exportFrame)
        expect(JSON.stringify(firstExportRec.instructions)).not.toContain('#123456')
        expect(style.hasPendingRecordings()).toBe(true)
        //预热后等待排空：正式导出渲染命中自定义录制
        await style.whenRecordingsSettled()
        const secondExportRec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), secondExportRec, exportFrame)
        expect(secondExportRec.instructions).toEqual(customPointIntr(mkPointInfo(1)))
    })

    it('按帧签名分桶：导出帧录制不顶掉编辑器帧缓存，来回切换均直接命中、不再请求', async () => {
        const session = makeFakeSession(drawPointsHandler)
        const style = new SandboxedStaStyle('test-style', '测试样式', session, { onUpdate: () => {} })
        style.markReady()
        const drawPointsCalls = () => session.calls.filter(c => c.path === 'staStyleHost.drawPoints').length
        //编辑器帧、导出帧先后填充
        const exportFrame: StaRenderFrameContext = { ...frame(), exporting: true }
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await style.whenRecordingsSettled()
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), exportFrame)
        await style.whenRecordingsSettled()
        expect(drawPointsCalls()).toBe(2)
        //回到编辑器帧：命中旧桶，零新增请求
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        expect(rec.instructions).toEqual(customPointIntr(mkPointInfo(1)))
        await flush()
        expect(drawPointsCalls()).toBe(2)
        //二次导出同样直接命中
        const rec2 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec2, exportFrame)
        expect(rec2.instructions).toEqual(customPointIntr(mkPointInfo(1)))
        await flush()
        expect(drawPointsCalls()).toBe(2)
    })

    it('桶数超上限时先进先出淘汰：第三种帧签名（palette 变化）挤掉最旧的编辑器桶', async () => {
        const session = makeFakeSession(drawPointsHandler)
        const style = new SandboxedStaStyle('test-style', '测试样式', session, { onUpdate: () => {} })
        style.markReady()
        const exportFrame: StaRenderFrameContext = { ...frame(), exporting: true }
        const otherPaletteFrame: StaRenderFrameContext = {
            ...frame(), palette: { ...frame().palette, staFill: '#ff0000' }
        }
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
        await style.whenRecordingsSettled()
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), exportFrame)
        await style.whenRecordingsSettled()
        //第三桶挤掉最旧的编辑器桶
        style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), otherPaletteFrame)
        await style.whenRecordingsSettled()
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(3)
        //未被淘汰的导出帧仍命中
        const rec2 = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec2, exportFrame)
        expect(rec2.instructions).toEqual(customPointIntr(mkPointInfo(1)))
        //编辑器帧缓存已被淘汰：miss → default 兜底并重新请求
        const rec = new StaCanvasRecorder()
        style.drawPoint(mkPointInfo(1), rec, frame())
        expect(JSON.stringify(rec.instructions)).not.toContain('#123456')
        expect(style.hasPendingRecordings()).toBe(true)
        await style.whenRecordingsSettled()
        expect(session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(4)
    })
})

describe('样式参数（2026-11，diy-style-params 批次 B：声明握手 + 决议值透传）', () => {
    beforeEach(() => {
        ensureDomStub()
        createTestPinia()
    })
    const paramDecls = [
        { name: 'badgeSize', type: 'number', default: 6, min: 1, max: 20 },
        { name: 'showRing', type: 'boolean', default: true }
    ]
    /** 假会话：styleMeta 携带 params 声明；drawPoints 默认全 defer，记录全部调用参数 */
    const mkParamSession = (params: unknown) => {
        const calls: { path: string, args: unknown[] }[] = []
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                calls.push({ path, args })
                if(path === 'staStyleHost.styleMeta')
                    return Promise.resolve({ id: 'x', displayName: 'x', params })
                if(path === 'staStyleHost.drawPoints')
                    return Promise.resolve((args[0] as unknown[]).map(() => [{ op: 'defer' }]))
                if(path === 'staStyleHost.styleMetas')
                    return Promise.resolve((args[0] as unknown[]).map(() => ({})))
                throw new Error('unexpected: ' + path)
            },
            terminate(){}
        }
        return { session, calls }
    }
    const lastDrawPointsParams = (calls: { path: string, args: unknown[] }[]) =>
        calls.filter(c => c.path === 'staStyleHost.drawPoints').at(-1)!.args[2]

    it('握手：合法参数声明经校验挂上 paramDecls；非法项 warn+丢弃（非致命）', async () => {
        const { session } = mkParamSession([
            paramDecls[0],
            { name: '1bad', type: 'number', default: 1 },
            paramDecls[1]
        ])
        const style = await createSandboxedStaStyle('// code', 'res:p1', { sessionFactory: () => session, onUpdate: () => {} })
        try{
            expect(style.paramDecls?.map(d => d.name)).toEqual(['badgeSize', 'showRing'])
        }finally{
            unregisterStaStyle('res:p1')
        }
    })

    it('未声明参数：paramDecls 为 undefined，drawPoints 收到恒 {} 的 paramsList', async () => {
        const { session, calls } = mkParamSession(undefined)
        const style = await createSandboxedStaStyle('// code', 'res:p2', { sessionFactory: () => session, onUpdate: () => {} })
        try{
            expect(style.paramDecls).toBeUndefined()
            style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
            await flush()
            expect(lastDrawPointsParams(calls)).toEqual([{}])
        }finally{
            unregisterStaStyle('res:p2')
        }
    })

    it('决议三层：单元级覆盖 > config 全局值 > 声明默认；越界钳制；参数变化触发重录', async () => {
        const { session, calls } = mkParamSession(paramDecls)
        const style = await createSandboxedStaStyle('// code', 'res:p3', { sessionFactory: () => session, onUpdate: () => {} })
        try{
            const cfg = useConfigStore()
            //声明默认值
            style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
            await flush()
            expect(lastDrawPointsParams(calls)).toEqual([{ badgeSize: 6, showRing: true }])
            //全局值覆盖默认（stamp 失配 → 重新请求）
            cfg.config.staStyleParams['res:p3'] = { badgeSize: 12 }
            style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
            await flush()
            expect(lastDrawPointsParams(calls)).toEqual([{ badgeSize: 12, showRing: true }])
            //单元级覆盖全局；未覆盖项仍落全局/默认
            const pt = mkPointInfo(1)
            pt.styleParams = { badgeSize: 3 }
            style.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(lastDrawPointsParams(calls)).toEqual([{ badgeSize: 3, showRing: true }])
            //越界 number 钳到 max；无效类型（字符串）视为未设置落默认
            cfg.config.staStyleParams['res:p3'] = { badgeSize: 999, showRing: 'yes' as unknown as boolean }
            style.drawPoint(mkPointInfo(1), new StaCanvasRecorder(), frame())
            await flush()
            expect(lastDrawPointsParams(calls)).toEqual([{ badgeSize: 20, showRing: true }])
            expect(calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(4)
        }finally{
            unregisterStaStyle('res:p3')
        }
    })

    it('决议值经 paramsList 送入沙箱脚本（真实 prelude/epilogue 本地会话）', async () => {
        const script = `
register('staStyle', {
    id: 'p', displayName: 'p',
    params: [{ name: 'badgeSize', type: 'number', default: 6, min: 1, max: 20 }],
    drawPoint(info, ctx, frame, params){ ctx.fillStyle = '#123456'; ctx.fillRect(info.pos[0], info.pos[1], params.badgeSize, params.badgeSize) },
    drawCluster(info, layers){ layers.body.beginPath(); layers.body.stroke() }
})
`
        const style = await createSandboxedStaStyle(script, 'res:p5', { sessionFactory: localSessionFactory, onUpdate: () => {} })
        try{
            useConfigStore().config.staStyleParams['res:p5'] = { badgeSize: 12 }
            style.drawPoint(mkPointInfo(1, 7, 8), new StaCanvasRecorder(), frame())
            await flush()
            const rec = new StaCanvasRecorder()
            style.drawPoint(mkPointInfo(1, 7, 8), rec, frame())
            expect(rec.instructions).toEqual([
                { op: 'set', p: 'fillStyle', v: '#123456' },
                { op: 'call', m: 'fillRect', args: [7, 8, 12, 12] }
            ])
        }finally{
            unregisterStaStyle('res:p5')
        }
    })

    it('meta 接收决议参数；参数变化使 meta 缓存与认领探针失效，随下批录制刷新', async () => {
        const script = `
register('staStyle', {
    id: 'mp', displayName: 'mp',
    params: [{ name: 'suppress', type: 'boolean', default: false }],
    drawPoint(info, ctx){ ctx.fillRect(info.pos[0], info.pos[1], 2, 2) },
    drawCluster(info, layers){ layers.body.beginPath(); layers.body.stroke() },
    meta(info, params){ return { noStaName: !!params.suppress } }
})
`
        const style = await createSandboxedStaStyle(script, 'res:p4', { sessionFactory: localSessionFactory, onUpdate: () => {} })
        try{
            const pt = mkPointInfo(1)
            style.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(style.meta(pt)).toEqual({ noStaName: false })
            expect(style.peekPointClaim(pt)).toBe('content')
            //参数变化 → meta stamp 失配 → 录制到达前 meta 回 {}、认领探针 unknown
            useConfigStore().config.staStyleParams['res:p4'] = { suppress: true }
            expect(style.meta(pt)).toEqual({})
            expect(style.peekPointClaim(pt)).toBe('unknown')
            //下批录制（drawPoint miss 触发）到达后 meta 刷新、探针恢复
            style.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(style.meta(pt)).toEqual({ noStaName: true })
            expect(style.peekPointClaim(pt)).toBe('content')
        }finally{
            unregisterStaStyle('res:p4')
        }
    })

    it('团级 clusterUnique（2026-11-03）：成员点覆盖聚合进 drawCluster 决议；clusterUnique:false 忽略成员', async () => {
        const calls: { path: string, args: unknown[] }[] = []
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                calls.push({ path, args })
                if(path === 'staStyleHost.styleMeta')
                    return Promise.resolve({ id: 'x', displayName: 'x', params: [
                        { name: 'badgeSize', type: 'number', default: 6, min: 1, max: 20 },
                        { name: 'label', type: 'string', default: '', clusterUnique: false }
                    ] })
                if(path === 'staStyleHost.drawPoints')
                    return Promise.resolve((args[0] as unknown[]).map(() => [{ op: 'defer' }]))
                if(path === 'staStyleHost.drawClusters')
                    return Promise.resolve((args[0] as unknown[]).map(() => ({
                        carpet: [], body: [{ op: 'set', p: 'fillStyle', v: '#123456' }],
                        core: [], linkMark: [], top: []
                    })))
                if(path === 'staStyleHost.styleMetas')
                    return Promise.resolve((args[0] as unknown[]).map(() => ({})))
                throw new Error('unexpected: ' + path)
            },
            terminate(){}
        }
        const style = await createSandboxedStaStyle('// code', 'res:p6',
            { sessionFactory: () => session, onUpdate: () => {} })
        const mkSlots = () => ({
            carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
            core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(),
            top: new StaCanvasRecorder()
        })
        const lastClParams = () =>
            calls.filter(c => c.path === 'staStyleHost.drawClusters').at(-1)!.args[2] as unknown[]
        try{
            //声明默认值
            style.drawCluster(mkClusterInfo([1, 2]), mkSlots(), frame())
            await flush()
            expect(lastClParams()).toEqual([{ badgeSize: 6, label: '' }])
            //成员覆盖：clusterUnique 缺省 true → 首个有效成员值；clusterUnique:false 忽略成员
            const cl = mkClusterInfo([1, 2])
            cl.pts[1].styleParams = { badgeSize: 12, label: '成员' }
            style.drawCluster(cl, mkSlots(), frame())
            await flush()
            expect(lastClParams()).toEqual([{ badgeSize: 12, label: '' }])
            //成员未设置的项落全局值；改成员值 → stamp 失配重新请求
            useConfigStore().config.staStyleParams['res:p6'] = { badgeSize: 15, label: '全局' }
            style.drawCluster(mkClusterInfo([1, 2]), mkSlots(), frame())
            await flush()
            expect(lastClParams()).toEqual([{ badgeSize: 15, label: '全局' }])
            expect(calls.filter(c => c.path === 'staStyleHost.drawClusters')).toHaveLength(3)
        }finally{
            unregisterStaStyle('res:p6')
        }
    })
})
