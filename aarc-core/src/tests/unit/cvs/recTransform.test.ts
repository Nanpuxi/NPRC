// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import {
    RecCanvasRecorder, playRecInstructions, replayRecInstructions
} from 'aarc-core/models/cvs/recordCanvas/adapters'
import {
    RecInstruction, shiftRecInstructions
} from 'aarc-core/models/cvs/recordCanvas/types'
import {
    REC_TRANSFORM_DEPTH_LIMIT, validateRecInstructions
} from 'aarc-core/models/cvs/recordCanvas/validate'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { buildSandboxTagStyleCode } from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { buildSandboxStyleCode } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { buildSandboxToolCode } from 'aarc-core/models/customTool/sandboxHost'

/**
 * 录制协议变换指令测试（2026-12-08，docs/diy/record-transform.md §6.1-3）：
 * save/restore/translate/rotate 的录制-回放 round trip、校验器配对/深度规则、
 * shiftRecInstructions 前缀注入重写
 */

/** log 式假 CvsContext：只实现本测试用到的调用面 */
function mkFakeCtx(){
    const log: [string, ...unknown[]][] = []
    const f = (name: string) => (...args: unknown[]) => { log.push([name, ...args]) }
    const ctx = {
        save: f('save'), restore: f('restore'),
        translateBy: f('translateBy'), rotate: f('rotate'), scale: f('scale'),
        beginPath: f('beginPath'), fillRect: f('fillRect'), fillText: f('fillText')
    } as unknown as CvsContext
    return { ctx, log }
}

const contentList = (): RecInstruction[] => [
    { op: 'call', m: 'save' },
    { op: 'call', m: 'translate', args: [10, 20] },
    { op: 'call', m: 'rotate', args: [0.5] },
    { op: 'call', m: 'scale', args: [-1, 1] },
    { op: 'call', m: 'fillText', args: ['文字', 0, 0] },
    { op: 'call', m: 'restore' }
]

describe('变换指令：录制与回放 round trip', () => {
    it('recorder 录为对应指令；replay 到 CvsContext 的调用序列正确（translate→translateBy）', () => {
        const rec = new RecCanvasRecorder()
        rec.save()
        rec.translate(10, 20)
        rec.rotate(0.5)
        rec.scale(-1, 1)
        rec.fillText('文字', 0, 0)
        rec.restore()
        expect(rec.instructions).toEqual(contentList())
        const { ctx, log } = mkFakeCtx()
        replayRecInstructions(rec.instructions, ctx, p => p as string)
        //回放器外层包一对 save/restore（约束 4：录制中的状态设置不泄漏到后续绘制）
        expect(log).toEqual([
            ['save'],
            ['save'], ['translateBy', 10, 20], ['rotate', 0.5], ['scale', -1, 1],
            ['fillText', '文字', 0, 0], ['restore'],
            ['restore']
        ])
    })

    it('playRecInstructions 重放到另一 recorder：指令逐条再生（recorder 逆变换）', () => {
        const rec2 = new RecCanvasRecorder()
        playRecInstructions(contentList(), rec2)
        expect(rec2.instructions).toEqual(contentList())
    })
})

describe('变换指令校验（配对/深度/参数）', () => {
    it('合法配对通过；零参 save/restore 无 args 字段亦通过', () => {
        expect(validateRecInstructions(contentList())).toBeUndefined()
        expect(validateRecInstructions([
            { op: 'call', m: 'save' }, { op: 'call', m: 'save' },
            { op: 'call', m: 'restore' }, { op: 'call', m: 'restore' }
        ])).toBeUndefined()
    })

    it('restore 无配对 save：拒绝', () => {
        expect(validateRecInstructions([
            { op: 'call', m: 'fillRect', args: [0, 0, 1, 1] },
            { op: 'call', m: 'restore' }
        ])).toContain('无配对的 save')
        //前缀深度中途为负同样拒绝（先 restore 后 save 不平衡）
        expect(validateRecInstructions([
            { op: 'call', m: 'restore' }, { op: 'call', m: 'save' }
        ])).toContain('无配对的 save')
    })

    it('结尾深度非 0（save 未闭合）：拒绝', () => {
        expect(validateRecInstructions([
            { op: 'call', m: 'save' }, { op: 'call', m: 'fillRect', args: [0, 0, 1, 1] }
        ])).toContain('未配对平衡')
    })

    it('嵌套深度超上限：拒绝；上限可经选项覆盖', () => {
        const deep = (n: number): RecInstruction[] => [
            ...Array.from({ length: n }, (): RecInstruction => ({ op: 'call', m: 'save' })),
            ...Array.from({ length: n }, (): RecInstruction => ({ op: 'call', m: 'restore' }))
        ]
        expect(validateRecInstructions(deep(REC_TRANSFORM_DEPTH_LIMIT))).toBeUndefined()
        expect(validateRecInstructions(deep(REC_TRANSFORM_DEPTH_LIMIT + 1))).toContain('嵌套深度超过上限')
        expect(validateRecInstructions(deep(3), { transformDepthLimit: 2 })).toContain('嵌套深度超过上限')
    })

    it('translate/rotate/scale 参数校验：个数与非有限数值', () => {
        expect(validateRecInstructions([{ op: 'call', m: 'translate', args: [1] } as never]))
            .toContain('参数个数')
        expect(validateRecInstructions([{ op: 'call', m: 'rotate', args: [NaN] }]))
            .toContain('有限数值')
        expect(validateRecInstructions([{ op: 'call', m: 'translate', args: [1, Infinity] }]))
            .toContain('有限数值')
        expect(validateRecInstructions([{ op: 'call', m: 'scale', args: [-1] } as never]))
            .toContain('参数个数')
        expect(validateRecInstructions([{ op: 'call', m: 'scale', args: [-1, NaN] }]))
            .toContain('有限数值')
    })
})

describe('shiftRecInstructions：前缀注入重写（§5.3）', () => {
    it('非零平移：首元素为 translate 指令，其余原样（引用共享），原列表不被修改', () => {
        const src = contentList()
        const shifted = shiftRecInstructions(src, 5, -3)
        expect(shifted[0]).toEqual({ op: 'call', m: 'translate', args: [5, -3] })
        expect(shifted.length).toBe(src.length + 1)
        for(let i = 0; i < src.length; i++)
            expect(shifted[i + 1]).toBe(src[i])
        expect(src[0]).toEqual({ op: 'call', m: 'save' }) //原列表未动
        //注入产物仍是合法录制（translate 无需配对）
        expect(validateRecInstructions(shifted)).toBeUndefined()
    })

    it('零平移：拷贝且不注入', () => {
        const src = contentList()
        const shifted = shiftRecInstructions(src, 0, 0)
        expect(shifted).toEqual(src)
        expect(shifted).not.toBe(src)
    })

    it('defer/none 标记与空列表：原样返回，不注入（保持唯一元素语义）', () => {
        expect(shiftRecInstructions([], 5, 5)).toEqual([])
        expect(shiftRecInstructions([{ op: 'defer' }], 5, 5)).toEqual([{ op: 'defer' }])
        expect(shiftRecInstructions([{ op: 'none' }], 5, 5)).toEqual([{ op: 'none' }])
    })
})

/**
 * 沙箱 prelude 集成（2026-12-08，docs/diy/record-transform.md §6.5）：真实
 * prelude/epilogue 经 new Function 本地执行（同 tagStyleStore.test.ts 的
 * localSampleFactory 技法），验证三类扩展的假 ctx 变换方法与指令产出
 */
function runSandboxCode(full: string): Record<string, Record<string, (...a: unknown[]) => unknown>> {
    const registered: Record<string, Record<string, (...a: unknown[]) => unknown>> = {}
    const fn = new Function('register', 'call', `return (async function(){ ${full} })()`)
    const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
        (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
    done.catch(() => { /* 注册失败路径由各用例自行断言 */ })
    return registered
}

describe('沙箱 prelude 集成：三类扩展的变换方法', () => {
    const rotateBody = `
        ctx.save(); ctx.translate(5, 7); ctx.rotate(0.3); ctx.scale(-1, 1);
        ctx.fillStyle = '#123456'; ctx.fillText('x', 0, 0); ctx.restore();`
    const expectedIntr: RecInstruction[] = [
        { op: 'call', m: 'save' },
        { op: 'call', m: 'translate', args: [5, 7] },
        { op: 'call', m: 'rotate', args: [0.3] },
        { op: 'call', m: 'scale', args: [-1, 1] },
        { op: 'set', p: 'fillStyle', v: '#123456' },
        { op: 'call', m: 'fillText', args: ['x', 0, 0] },
        { op: 'call', m: 'restore' }
    ]

    it('tagStyle：drawTag 内变换调用 → 指令产出且过校验', async () => {
        const host = runSandboxCode(buildSandboxTagStyleCode(
            `register('tagStyle', { id: 'rot', displayName: 'rot', drawTag: function(info, ctx){${rotateBody} } });`))
        const out = await host.tagStyleHost.drawTags([{ tag: { pos: [5, 7] } }], {}, {}) as RecInstruction[][]
        expect(out[0]).toEqual(expectedIntr)
        expect(validateRecInstructions(out[0])).toBeUndefined()
    })

    it('staStyle：drawPoint 内变换调用 → 指令产出且过校验', async () => {
        const host = runSandboxCode(buildSandboxStyleCode(
            `register('staStyle', { id: 'rot', displayName: 'rot',
                drawPoint: function(info, ctx){${rotateBody} },
                drawCluster: function(info, slots){ return 'default' },
                meta: function(){ return {} } });`))
        const out = await host.staStyleHost.drawPoints([{ pos: [5, 7] }], {}, {}) as RecInstruction[][]
        expect(out[0]).toEqual(expectedIntr)
        expect(validateRecInstructions(out[0])).toBeUndefined()
    })

    it('customTool：draw 内变换调用 → 指令产出且过校验', async () => {
        const host = runSandboxCode(buildSandboxToolCode(
            `register('customTool', { id: 'rot', displayName: 'rot', draw: function(data, ctx){${rotateBody} } });`))
        const out = await host.customToolHost.draw({}, {}, {}) as RecInstruction[]
        expect(out).toEqual(expectedIntr)
        expect(validateRecInstructions(out)).toBeUndefined()
    })

    it('失衡脚本（save 未闭合）：录制产出后宿主校验拒绝（回退 default 的依据）', async () => {
        const host = runSandboxCode(buildSandboxTagStyleCode(
            `register('tagStyle', { id: 'bad', displayName: 'bad', drawTag: function(info, ctx){
                ctx.save(); ctx.fillText('x', 0, 0);
            } });`))
        const out = await host.tagStyleHost.drawTags([{ tag: { pos: [0, 0] } }], {}, {}) as RecInstruction[][]
        expect(validateRecInstructions(out[0])).toContain('未配对平衡')
    })
})
