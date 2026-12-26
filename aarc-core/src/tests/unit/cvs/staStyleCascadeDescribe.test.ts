// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { LineType } from 'aarc-core/models/save'
import { describeStaStyleCascade, staStyleLeveledParamDecls, staStyleParamFallbacksOf } from 'aarc-core/models/cvs/staStyle/cascadeDescribe'
import { StyleParamDecl } from 'aarc-core/models/cvs/recordCanvas/params'
import { clearStaCascadeMemo } from 'aarc-core/models/cvs/staStyle/cascadeRuntime'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { createEmptySave, createPoint, createLine } from '../../helpers/saveFactory'

const registered: string[] = []
function mkPlainStyle(id: string): StationStyle {
    registered.push(id)
    const style: StationStyle = {
        id, displayName: id,
        drawPoint(){}, drawCluster(){}, meta(){ return {} }
    }
    registerStaStyle(style)
    return style
}

beforeEach(() => {
    ensureDomStub()
    createTestPinia()
    clearStaCascadeMemo()
})
afterEach(() => {
    while(registered.length)
        unregisterStaStyle(registered.pop()!)
    clearStaCascadeMemo()
})

/** 存档骨架（meta 带 textTagIconsVersion 避免 normalize 注入默认图标，见 AGENTS.md） */
function setupSave(overrides?: Parameters<typeof createEmptySave>[0]){
    const save = createEmptySave({
        points: [createPoint(1), createPoint(2)],
        meta: { textTagIconsVersion: 1 },
        ...overrides
    })
    useSaveStore().save = save
    return save
}
const ptOf = (id: number) => useSaveStore().save!.points.find(p => p.id === id)!
const lineOf = (id: number) => useSaveStore().save!.lines.find(l => l.id === id)!

describe('describeStaStyleCascade：点目标', () => {
    it('逐级摘要：点 → 线 → 组 → 全局；未设置层 set=false', () => {
        mkPlainStyle('p1')
        mkPlainStyle('l1')
        mkPlainStyle('g1')
        mkPlainStyle('gl')
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleChain: ['l1'] })],
            lineGroups: [{ id: 1, name: 'G组', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        ptOf(1).staStyleChain = ['p1']
        const desc = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc.levels.map(l => l.level)).toEqual(['point', 'line', 'group', 'global'])
        expect(desc.levels.map(l => l.set)).toEqual([true, true, true, true])
        expect(desc.levels[0].items.map(i => i.name)).toEqual(['p1'])
        expect(desc.levels[1].ownerName).toBe('测试线路')
        expect(desc.levels[2].ownerName).toBe('G组')
        expect(desc.levels[3].items[0].name).toBe('gl')
        expect(desc.infection).toEqual([])
        //全部缺省：各层均未设置（级联 = 纯全局兜底）
        const bare = describeStaStyleCascade({ kind: 'point', pt: ptOf(2) })
        expect(bare.levels.map(l => l.set)).toEqual([false, false, false, true])
    })

    it('线路级候选：换乘点列出全部族主线、优先级与生效者；无优先级附兜底注', () => {
        mkPlainStyle('l1')
        mkPlainStyle('l2')
        setupSave({
            lines: [
                createLine([1], { id: 11, name: '一号线', staStyleChain: ['l1'] }),
                createLine([1], { id: 12, name: '二号线', staStyleChain: ['l2'] })
            ]
        })
        //无优先级：族内主线（存档顺序首条）兜底，附说明
        const desc1 = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        const lv1 = desc1.levels[1]
        expect(lv1.ownerName).toBe('一号线')
        expect(lv1.candidates).toEqual([
            { name: '一号线', priority: 0, hasChain: true, effective: true },
            { name: '二号线', priority: 0, hasChain: true, effective: false }
        ])
        expect(lv1.note).toContain('族内主线兜底')
        //设优先级：大者生效，不再附兜底注
        lineOf(12).staStylePriority = 10
        const desc2 = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        const lv2 = desc2.levels[1]
        expect(lv2.ownerName).toBe('二号线')
        expect(lv2.candidates?.find(c => c.name === '二号线')?.effective).toBe(true)
        expect(lv2.note).toBeUndefined()
        //未设链的线路不是归属候选（candidates 仍列出，hasChain=false）
        lineOf(12).staStyleChain = undefined
        const desc3 = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc3.levels[1].ownerName).toBe('一号线')
        expect(desc3.levels[1].candidates?.find(c => c.name === '二号线')?.hasChain).toBe(false)
    })

    it('单线路点不列候选', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        const desc = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc.levels[1].candidates).toBeUndefined()
    })

    it('条目元数据：scope 摘要并集、spread 与矛盾警告、未加载标注、默认样式', () => {
        mkPlainStyle('a')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        ptOf(1).staStyleChain = ['a', 'res:99', 'default']
        ptOf(1).staStyleChainScopes = { a: { cluster: false, clusterMember: false } }
        ptOf(1).staStyleChainSpread = { a: 'cluster' }
        const desc = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        const lv = desc.levels[0]
        expect(lv.items.map(i => [i.key, i.name, i.loaded])).toEqual([
            ['a', 'a', true],
            ['res:99', '样式#99', false],
            ['default', '默认样式', true]
        ])
        //允许类别并集：a 取消两类 + default 全允许 → 并集全类别
        expect(lv.scopeFull).toBe(true)
        //a 的 spread=cluster 与 clusterMember 未勾选矛盾 → 警告
        expect(lv.items[0].warnings[0]).toContain('等同不传染')
        //spread=link 的警告文案不同
        ptOf(1).staStyleChainSpread = { a: 'link' }
        const desc2 = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc2.levels[0].items[0].warnings[0]).toContain('只统一团/链接的团级绘制')
        //单层条目并集收窄时给"仅接管"摘要
        ptOf(1).staStyleChain = ['a']
        ptOf(1).staStyleChainScopes = { a: { cluster: false } }
        const desc3 = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc3.levels[0].scopeFull).toBe(false)
        expect(desc3.levels[0].scopeSummary).toEqual(['单线站', '单点换乘站', '车站团成员'])
    })

    it("显式 'default' 截断标注：截断层 cutsBelow、其后各级 cutOff、default 之后条目 ignored", () => {
        mkPlainStyle('a')
        mkPlainStyle('gl')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        ptOf(1).staStyleChain = ['a', 'default', 'res:9']
        useConfigStore().config.staStyleChain = ['gl']
        const desc = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        const [ptLv, lineLv, groupLv, globalLv] = desc.levels
        expect(ptLv.cutsBelow).toBe(true)
        expect(ptLv.items.map(i => [i.key, !!i.ignored])).toEqual([
            ['a', false], ['default', false], ['res:9', true]
        ])
        expect(lineLv.cutOff).toBe(true)
        expect(groupLv.cutOff).toBe(true)
        expect(globalLv.cutOff).toBe(true)
        //无截断时各级不带标注
        ptOf(1).staStyleChain = ['a']
        const plain = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(plain.levels.every(l => !l.cutsBelow && !l.cutOff)).toBe(true)
    })

    it('感染态：弱传染获胜者前置 → infection 列出（与渲染洪泛同源）', () => {
        mkPlainStyle('w')
        setupSave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] }
            ],
            lines: [createLine([1, 2], { id: 11 })]
        })
        //无传染配置 → 无感染
        expect(describeStaStyleCascade({ kind: 'point', pt: ptOf(1) }).infection).toEqual([])
        //点2 的点级链 w（spread=cluster）赢得团 → 传染全团成员
        ptOf(2).staStyleChain = ['w']
        ptOf(2).staStyleChainSpread = { w: 'cluster' }
        const desc = describeStaStyleCascade({ kind: 'point', pt: ptOf(1) })
        expect(desc.infection).toEqual([{ name: 'w', spread: 'cluster' }])
    })
})

describe('describeStaStyleCascade：线路目标', () => {
    it('本线路 → 所属线路组 → 全局；悬空组降级为未设置', () => {
        mkPlainStyle('l1')
        mkPlainStyle('g1')
        mkPlainStyle('gl')
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleChain: ['l1'] })],
            lineGroups: [{ id: 1, name: 'G组', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const desc = describeStaStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(desc.levels.map(l => l.level)).toEqual(['line', 'group', 'global'])
        expect(desc.levels.map(l => l.ownerName)).toEqual([undefined, 'G组', undefined])
        expect(desc.levels.every(l => l.set)).toBe(true)
        //悬空组（组不存在）：组级未设置
        lineOf(11).group = 99
        const desc2 = describeStaStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(desc2.levels[1].set).toBe(false)
        expect(desc2.levels[1].ownerName).toBeUndefined()
    })

    it('支线附"跟随主线"提示', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, name: '主线一' }),
                createLine([2], { id: 12, parent: 11, staStyleChain: ['x'] })
            ]
        })
        const desc = describeStaStyleCascade({ kind: 'line', line: lineOf(12) })
        expect(desc.levels[0].note).toContain('支线')
        expect(desc.levels[0].note).toContain('主线一')
        //主线自身无提示
        const main = describeStaStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(main.levels[0].note).toBeUndefined()
    })

    it('未指派组的线路：组级显示默认分组设置（2026-11-11）', () => {
        mkPlainStyle('gd')
        mkPlainStyle('gl')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        useConfigStore().config.staStyleChain = ['gl']
        useConfigStore().config.lineGroupDefault = { staStyleChain: ['gd'] }
        const desc = describeStaStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(desc.levels[1].ownerName).toBe('默认分组')
        expect(desc.levels[1].items.map(i => i.name)).toEqual(['gd'])
        //清空默认分组设置：组级回到未设置
        useConfigStore().config.lineGroupDefault = {}
        const desc2 = describeStaStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(desc2.levels[1].set).toBe(false)
    })
})

describe('describeStaStyleCascade：线路组目标', () => {
    it('本线路组 → 全局', () => {
        mkPlainStyle('g1')
        mkPlainStyle('gl')
        setupSave({
            lineGroups: [{ id: 1, name: 'G组', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const desc = describeStaStyleCascade({ kind: 'group', group: useSaveStore().save!.lineGroups![0] })
        expect(desc.levels.map(l => l.level)).toEqual(['group', 'global'])
        expect(desc.levels[0].items.map(i => i.name)).toEqual(['g1'])
        expect(desc.levels[1].items.map(i => i.name)).toEqual(['gl'])
        expect(desc.infection).toEqual([])
    })
})

describe('staStyleLeveledParamDecls / staStyleParamFallbacksOf：线/组级参数入口（§9.4）', () => {
    const numDecl = (name: string, def: number, scope?: 'global' | 'unit' | 'both'): StyleParamDecl =>
        ({ name, type: 'number', default: def, ...(scope ? { scope } : {}) })
    function mkStyleWithDecls(id: string, decls: StyleParamDecl[]): StationStyle {
        registered.push(id)
        const style: StationStyle = {
            id, displayName: id, paramDecls: decls,
            drawPoint(){}, drawCluster(){}, meta(){ return {} }
        }
        registerStaStyle(style)
        return style
    }

    it('并集：同名合并、链序优先、global 作用域过滤、逐层截断', () => {
        mkStyleWithDecls('a', [numDecl('x', 1), numDecl('y', 2), numDecl('gOnly', 9, 'global')])
        mkStyleWithDecls('b', [numDecl('y', 20), numDecl('z', 3)])
        mkStyleWithDecls('c', [numDecl('w', 4)])
        setupSave()
        //a 在前：同名 y 取 a 的声明；gOnly 不出现；'default' 截断本层（c 不进入）
        const rows = staStyleLeveledParamDecls([['a', 'b'], ['default', 'c']])
        expect(rows.map(r => [r.decl.name, r.styleId, r.decl.default])).toEqual([
            ['x', 'a', 1], ['y', 'a', 2], ['z', 'b', 3]
        ])
        //未注册 id 截断本层，但不影响下一层
        const rows2 = staStyleLeveledParamDecls([['missing', 'a'], ['c']])
        expect(rows2.map(r => r.decl.name)).toEqual(['w'])
        //显式 'default' 截断级联：更低层不参与
        const rows3 = staStyleLeveledParamDecls([['a'], ['default'], ['c']])
        expect(rows3.map(r => r.decl.name)).toEqual(['x', 'y'])
        //空链 → 空并集
        expect(staStyleLeveledParamDecls([undefined, []])).toEqual([])
    })

    it('fallbacks：下层单元值 ?? 全局值 ?? 声明默认', () => {
        mkStyleWithDecls('a', [numDecl('x', 1), numDecl('u', 2, 'unit')])
        setupSave()
        useConfigStore().config.staStyleParams = { a: { x: 100, u: 200 } }
        const rows = staStyleLeveledParamDecls([['a']])
        //无下层单元值：x 取全局 100；u 为 unit 作用域（不看全局）→ 默认 2
        expect(staStyleParamFallbacksOf(rows, undefined)).toEqual({ x: 100, u: 2 })
        //有下层单元值：x 取下层 5；u 取下层 7
        expect(staStyleParamFallbacksOf(rows, { x: 5, u: 7 })).toEqual({ x: 5, u: 7 })
    })
})
