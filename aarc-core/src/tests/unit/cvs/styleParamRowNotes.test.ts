// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import {
    StyleClaimProbeResult, collectStyleClaimNotes, nameOnlyRowNotes, rowNotesByParamName
} from 'aarc-core/models/cvs/recordCanvas/paramRowNotes'
import { StyleParamDecl } from 'aarc-core/models/cvs/recordCanvas/params'
import { registerTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { TagStyle } from 'aarc-core/models/cvs/tagStyle/types'
import { clearTagCascadeMemo } from 'aarc-core/models/cvs/tagStyle/cascade'
import { tagStyleClaimNotesForTag, tagStyleNameOf } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { staStyleClaimNotesForPoint, staStyleNameOf } from 'aarc-core/models/cvs/staStyle/cascadeDescribe'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createLine, createPoint } from '../../helpers/saveFactory'

/**
 * 参数行"来源样式/接管状态"标注测试（2026-12-08，docs/diy/todo/param-item-display.md）：
 * - collectStyleClaimNotes 链序遍历：认领/顺延/上级已接管/判定中/无探针的传播规则
 * - 两侧 cascadeDescribe 的标注函数：以带假探针的内联样式断言逐样式结论
 * - 行标注映射（rowNotesByParamName/nameOnlyRowNotes）与样式名查找
 */

const registeredTags: string[] = []
function mkTagProbeStyle(id: string, claim?: StyleClaimProbeResult, displayName?: string): TagStyle {
    registeredTags.push(id)
    const style = {
        id, displayName: displayName ?? id,
        drawTag(){}, meta(){ return {} },
        ...(claim !== undefined ? { peekTagClaim: () => claim } : {})
    } as TagStyle
    registerTagStyle(style)
    return style
}
const registeredStas: string[] = []
function mkStaProbeStyle(id: string, claim?: StyleClaimProbeResult, displayName?: string): StationStyle {
    registeredStas.push(id)
    const style = {
        id, displayName: displayName ?? id,
        drawPoint(){}, drawCluster(){}, meta(){ return {} },
        ...(claim !== undefined ? { peekPointClaim: () => claim } : {})
    } as StationStyle
    registerStaStyle(style)
    return style
}

function setupSave(overrides?: Parameters<typeof createEmptySave>[0]){
    const save = createEmptySave({ meta: { textTagIconsVersion: 1 }, ...overrides })
    useSaveStore().save = save
    return save
}

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
})
afterEach(() => {
    const cfg = useConfigStore().config
    cfg.tagStyleChain = []
    cfg.staStyleChain = []
    cfg.staStyleChainScopes = {}
    cfg.lineGroupDefault = {}
    while(registeredTags.length)
        unregisterTagStyle(registeredTags.pop()!)
    while(registeredStas.length)
        unregisterStaStyle(registeredStas.pop()!)
    clearTagCascadeMemo()
})

describe('collectStyleClaimNotes：链序遍历的传播规则', () => {
    const stylesOf = (...ids: string[]) => ids.map(id => ({ id, displayName: `名${id}` }))
    const probeMap = (m: Record<string, StyleClaimProbeResult>) =>
        (s: { id: string }) => m[s.id] ? () => m[s.id] : undefined

    it('首个认领者接管；其后一律 blocked', () => {
        const notes = collectStyleClaimNotes(stylesOf('a', 'b', 'c'),
            probeMap({ a: 'defer', b: 'content', c: 'content' }))
        expect(notes['a'].claim).toBe('defer')
        expect(notes['b'].claim).toBe('claiming')
        expect(notes['c'].claim).toBe('blocked')
        expect(notes['b'].name).toBe('名b')
    })
    it('none（显式画空）同样视为认领', () => {
        const notes = collectStyleClaimNotes(stylesOf('a', 'b'), probeMap({ a: 'none', b: 'content' }))
        expect(notes['a'].claim).toBe('claiming')
        expect(notes['b'].claim).toBe('blocked')
    })
    it('unknown（录制未到达）记 pending；已知认领者之后的条目仍记 blocked', () => {
        //a 未定：b 是否接管取决于 a 的最终结论 → pending；
        //但 b 已知认领，c 无论 a 的结论如何都轮不到 → blocked
        const notes = collectStyleClaimNotes(stylesOf('a', 'b', 'c'),
            probeMap({ a: 'unknown', b: 'content', c: 'defer' }))
        expect(notes['a'].claim).toBe('pending')
        expect(notes['b'].claim).toBe('pending')
        expect(notes['c'].claim).toBe('blocked')
        //b 也只是 defer 时，c 的归属同样不可定 → pending
        const notes2 = collectStyleClaimNotes(stylesOf('a', 'b', 'c'),
            probeMap({ a: 'unknown', b: 'defer', c: 'content' }))
        expect(notes2['b'].claim).toBe('pending')
        expect(notes2['c'].claim).toBe('pending')
    })
    it('无探针（非沙箱样式）记 unavailable 并使后续不可定', () => {
        const notes = collectStyleClaimNotes(stylesOf('a', 'b'), probeMap({ b: 'content' }))
        expect(notes['a'].claim).toBe('unavailable')
        expect(notes['b'].claim).toBe('pending')
    })
    it('同一 id 多次出现只保留首次（与参数并集"链序优先"同口径）', () => {
        const notes = collectStyleClaimNotes(stylesOf('a', 'a'), probeMap({ a: 'content' }))
        expect(Object.keys(notes)).toEqual(['a'])
        expect(notes['a'].claim).toBe('claiming')
    })
})

describe('tagStyleClaimNotesForTag：对编辑中标签的运行时探针判定', () => {
    const mkTag = (id: number, overrides?: Partial<TextTag>): TextTag =>
        ({ id, pos: [id * 10, id * 10], ...overrides })

    it('defer/content/content → 顺延/接管中/上级已接管；来源名取 displayName', () => {
        mkTagProbeStyle('a', 'defer', '甲')
        mkTagProbeStyle('b', 'content', '乙')
        mkTagProbeStyle('c', 'content', '丙')
        setupSave()
        const tag = mkTag(1, { tagStyleChain: ['a', 'b', 'c'] })
        const notes = tagStyleClaimNotesForTag(tag)
        expect(notes['a']).toEqual({ name: '甲', claim: 'defer' })
        expect(notes['b']).toEqual({ name: '乙', claim: 'claiming' })
        expect(notes['c']).toEqual({ name: '丙', claim: 'blocked' })
    })
    it('无链（default 直画）→ 空标注', () => {
        setupSave()
        expect(tagStyleClaimNotesForTag(mkTag(1))).toEqual({})
    })
    it('录制未到达（unknown）→ 判定中', () => {
        mkTagProbeStyle('a', 'unknown')
        setupSave()
        const tag = mkTag(1, { tagStyleChain: ['a'] })
        expect(tagStyleClaimNotesForTag(tag)['a'].claim).toBe('pending')
    })
    it('非沙箱样式（无探针）→ 无法判定', () => {
        mkTagProbeStyle('a')
        setupSave()
        const tag = mkTag(1, { tagStyleChain: ['a'] })
        expect(tagStyleClaimNotesForTag(tag)['a'].claim).toBe('unavailable')
    })
})

describe('staStyleClaimNotesForPoint：对编辑中点的运行时探针判定', () => {
    function setupPt(){
        setupSave({
            points: [createPoint(1)],
            lines: [createLine([1], { id: 11, group: undefined })]
        })
        return useSaveStore().save!.points[0]
    }
    it('defer/content → 顺延/接管中', () => {
        mkStaProbeStyle('a', 'defer')
        mkStaProbeStyle('b', 'content')
        const pt = setupPt()
        useConfigStore().config.staStyleChain = ['a', 'b']
        const notes = staStyleClaimNotesForPoint(pt)
        expect(notes['a'].claim).toBe('defer')
        expect(notes['b'].claim).toBe('claiming')
    })
    it('scope 取消勾选本点类别：经 ScopedStaStyle 顺延（内层探针不被采纳）', () => {
        mkStaProbeStyle('a', 'content')
        mkStaProbeStyle('b', 'content')
        const pt = setupPt()
        const cfg = useConfigStore().config
        cfg.staStyleChain = ['a', 'b']
        cfg.staStyleChainScopes = { a: { singleLine: false } }
        const notes = staStyleClaimNotesForPoint(pt)
        expect(notes['a'].claim).toBe('defer')
        expect(notes['b'].claim).toBe('claiming')
    })
    it('无链（default 直画）→ 空标注', () => {
        const pt = setupPt()
        expect(staStyleClaimNotesForPoint(pt)).toEqual({})
    })
})

describe('行标注映射与样式名查找', () => {
    const declOf = (name: string): StyleParamDecl => ({ name, type: 'number', default: 0 })
    it('rowNotesByParamName：逐样式标注 → 按参数名键控', () => {
        const rows = [
            { decl: declOf('p1'), styleId: 'a' },
            { decl: declOf('p2'), styleId: 'b' },
            { decl: declOf('p3'), styleId: 'missing' }
        ]
        const notes = rowNotesByParamName(rows, {
            a: { name: '甲', claim: 'claiming' },
            b: { name: '乙', claim: 'defer' }
        })
        expect(notes).toEqual({
            p1: { name: '甲', claim: 'claiming' },
            p2: { name: '乙', claim: 'defer' }
        })
    })
    it('nameOnlyRowNotes：只标注来源样式名（线/组面板口径）', () => {
        const rows = [{ decl: declOf('p1'), styleId: 'a' }]
        expect(nameOnlyRowNotes(rows, id => `名${id}`)).toEqual({ p1: { name: '名a' } })
    })
    it('样式名查找：已注册取 displayName；未注册按存档条目占位', () => {
        mkTagProbeStyle('t1', 'defer', '标签样式甲')
        mkStaProbeStyle('s1', 'defer', '车站样式甲')
        setupSave()
        expect(tagStyleNameOf('t1')).toBe('标签样式甲')
        expect(staStyleNameOf('s1')).toBe('车站样式甲')
        expect(tagStyleNameOf('res:98')).toBe('样式#98')
        expect(staStyleNameOf('res:99')).toBe('样式#99')
        expect(tagStyleNameOf('default')).toBe('默认样式')
    })
})
