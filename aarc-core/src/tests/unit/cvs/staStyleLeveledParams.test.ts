// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { LineType } from 'aarc-core/models/save'
import {
    getStaStyleParamsOwnerLine, getStaStyleParamsOwnerGroup, mergeLeveledStaStyleParams
} from 'aarc-core/models/cvs/staStyle/owner'
import { collectClusterInfo, collectPointInfo } from 'aarc-core/models/cvs/staStyle/collect'
import {
    resolveClusterStyleParams, resolveStyleParams, StyleParamDecl
} from 'aarc-core/models/cvs/recordCanvas/params'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { createEmptySave, createPoint, createLine } from '../../helpers/saveFactory'

beforeEach(() => {
    ensureDomStub()
    createTestPinia()
})

/** 存档骨架（meta 带 textTagIconsVersion 避免 normalize 注入默认图标，见 AGENTS.md） */
function setupSave(overrides?: Parameters<typeof createEmptySave>[0]){
    const save = createEmptySave({
        points: [createPoint(1), createPoint(2), createPoint(3), createPoint(4)],
        meta: { textTagIconsVersion: 1 },
        ...overrides
    })
    useSaveStore().save = save
    return save
}
const ptOf = (id: number) => useSaveStore().save!.points.find(p => p.id === id)!

describe('参数归属：getStaStyleParamsOwnerLine', () => {
    it('点不属于任何线路 → undefined', () => {
        setupSave({ lines: [createLine([2], { id: 11, staStyleParams: { a: 1 } })] })
        expect(getStaStyleParamsOwnerLine(1)).toBeUndefined()
    })

    it('单条族主线设参数 → 该线（不要求设链）', () => {
        setupSave({ lines: [createLine([1], { id: 11, staStyleParams: { a: 1 } })] })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(11)
    })

    it('未设参数的线路不参与（即使设了链）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['x'] }),
                createLine([1], { id: 12, staStyleParams: { a: 1 } })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(12)
    })

    it('多条族主线竞争：staStylePriority 大者胜', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: { a: 1 } }),
                createLine([1], { id: 12, staStyleParams: { a: 2 }, staStylePriority: 10 })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(12)
    })

    it('并列/全缺省 → 按 lines 顺序（第一族主线）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: { a: 1 } }),
                createLine([1], { id: 12, staStyleParams: { a: 2 } })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(11)
    })

    it('支线设参数而主线不设 → undefined；主线设参数 → 主线（支线参数不生效）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11 }),
                createLine([1], { id: 12, parent: 11, staStyleParams: { a: 2 } })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)).toBeUndefined()
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: { a: 1 } }),
                createLine([1], { id: 12, parent: 11, staStyleParams: { a: 2 } })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(11)
    })
})

describe('参数归属：getStaStyleParamsOwnerGroup', () => {
    it('点所属线路的组设参数 → 该组', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1 })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { a: 1 } }]
        })
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(1)
    })

    it('悬空 group（组不存在）不贡献候选', () => {
        setupSave({ lines: [createLine([1], { id: 11, group: 99 })] })
        expect(getStaStyleParamsOwnerGroup(1)).toBeUndefined()
    })

    it('多组竞争：优先级大者胜；并列按 lineGroups 顺序', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12, group: 2 })
            ],
            lineGroups: [
                { id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { a: 1 } },
                { id: 2, name: 'g2', lineType: LineType.common, staStyleParams: { a: 2 }, staStylePriority: 5 }
            ]
        })
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(2)
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12, group: 2 })
            ],
            lineGroups: [
                { id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { a: 1 } },
                { id: 2, name: 'g2', lineType: LineType.common, staStyleParams: { a: 2 } }
            ]
        })
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(1)
    })

    it('未设参数的组不参与', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12, group: 2 })
            ],
            lineGroups: [
                { id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['x'] },
                { id: 2, name: 'g2', lineType: LineType.common, staStyleParams: { a: 2 } }
            ]
        })
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(2)
    })
})

describe('参数归属：默认分组（config.lineGroupDefault，2026-11-11）', () => {
    it('未指派组的线路 → 默认分组是参数候选并参与预合并', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        useConfigStore().config.lineGroupDefault = { staStyleParams: { a: 1 } }
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(0)
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ a: 1 })
    })

    it('点所属线路全部指派了组 → 默认分组不是参数候选', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1 })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common }]
        })
        useConfigStore().config.lineGroupDefault = { staStyleParams: { a: 1 } }
        expect(getStaStyleParamsOwnerGroup(1)).toBeUndefined()
        expect(mergeLeveledStaStyleParams(ptOf(1))).toBeUndefined()
    })

    it('竞争规则同组级：并列真实组胜，默认分组可用优先级反超', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { a: 1 } }]
        })
        useConfigStore().config.lineGroupDefault = { staStyleParams: { a: 9 } }
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(1)
        useConfigStore().config.lineGroupDefault = { staStyleParams: { a: 9 }, staStylePriority: 5 }
        expect(getStaStyleParamsOwnerGroup(1)?.id).toBe(0)
    })
})

describe('预合并：mergeLeveledStaStyleParams', () => {
    it('三层全缺省 → undefined', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toBeUndefined()
    })

    it('仅点层 → 返回 pt.staStyleParams 原引用（分层前行为逐字节一致）', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        const pt = ptOf(1)
        pt.staStyleParams = { a: 1 }
        expect(mergeLeveledStaStyleParams(pt)).toBe(pt.staStyleParams)
    })

    it('仅线层 / 仅组层 → 对应层参数（新对象）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: { a: 1 } }),
                createLine([2], { id: 12, group: 1 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { b: 2 } }]
        })
        const lineMerged = mergeLeveledStaStyleParams(ptOf(1))
        expect(lineMerged).toEqual({ a: 1 })
        expect(lineMerged).not.toBe(useSaveStore().save!.lines[0].staStyleParams)
        expect(mergeLeveledStaStyleParams(ptOf(2))).toEqual({ b: 2 })
    })

    it('点 + 线 + 组三层 → 点 > 线 > 组逐键覆盖，各层独有键保留', () => {
        setupSave({
            lines: [createLine([1], {
                id: 11, group: 1,
                staStyleParams: { shared: 'line', lineOnly: 1, groupAndLine: 'line' }
            })],
            lineGroups: [{
                id: 1, name: 'g1', lineType: LineType.common,
                staStyleParams: { shared: 'group', groupOnly: 2, groupAndLine: 'group' }
            }]
        })
        ptOf(1).staStyleParams = { shared: 'pt', ptOnly: 3 }
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({
            shared: 'pt', lineOnly: 1, groupAndLine: 'line', groupOnly: 2, ptOnly: 3
        })
    })

    it('线 + 组（无点覆盖）→ 线压组', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleParams: { k: 'line' } })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { k: 'group', g: 1 } }]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line', g: 1 })
    })

    it('空对象 {} 视为未设置（不产生归属）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: {} }),
                createLine([1], { id: 12, staStyleParams: { a: 2 } })
            ]
        })
        expect(getStaStyleParamsOwnerLine(1)?.id).toBe(12)
        setupSave({ lines: [createLine([1], { id: 11, staStyleParams: {} })] })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toBeUndefined()
    })
})

describe('参数恒参与合并（2026-12-07 修订，原"参数跟随认领"静态近似作废）', () => {
    it('线链取消该类别 → 线参数仍参与合并（认领只影响绘制归属，不影响参数可达性）', () => {
        setupSave({
            lines: [createLine([1], {
                id: 11, group: 1,
                staStyleChain: ['x'], staStyleChainScopes: { x: { singlePtTransfer: false } },
                staStyleParams: { k: 'line' }
            })],
            lineGroups: [{
                id: 1, name: 'g1', lineType: LineType.common,
                staStyleChain: ['x'], staStyleParams: { k: 'group', g: 1 }
            }]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line', g: 1 })
    })

    it('未设链的线/组参数照常生效（批次 A2 正交字段拍板不推翻）', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleParams: { k: 'line' } })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { g: 1 } }]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line', g: 1 })
    })

    it("链条目 scopes/'default' 截断均不影响参数合并", () => {
        setupSave({
            lines: [createLine([1], {
                id: 11,
                staStyleChain: ['x', 'default', 'y'],
                staStyleChainScopes: { x: { singleLine: false } },
                staStyleParams: { k: 'line' }
            })]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line' })
    })

    it('点级链取消类别 → 点参数仍参与合并', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        const pt = ptOf(1)
        pt.staStyleChain = ['x']
        pt.staStyleChainScopes = { x: { singleLine: false } }
        pt.staStyleParams = { k: 'pt' }
        expect(mergeLeveledStaStyleParams(pt)).toEqual({ k: 'pt' })
    })

    it('scope 配置变化（换引用）不改变参数合并结果', () => {
        setupSave({
            lines: [createLine([1], {
                id: 11, staStyleChain: ['x'], staStyleParams: { k: 'line' }
            })]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line' })
        useSaveStore().save!.lines[0].staStyleChainScopes = { x: { singleLine: false } }
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line' })
    })

    it('collectClusterInfo：成员参数表不再按 cluster 类别重过滤（线链取消车站团 → 线参数仍入团）', () => {
        setupSave({
            lines: [createLine([1], {
                id: 11, group: 1,
                staStyleChain: ['x'], staStyleChainScopes: { x: { cluster: false } },
                staStyleParams: { k: 'line' }
            })],
            lineGroups: [{
                id: 1, name: 'g1', lineType: LineType.common,
                staStyleChain: ['x'], staStyleParams: { k: 'group' }
            }]
        })
        const info = collectClusterInfo(
            [ptOf(1)], [[0, 0], [10, 0], [10, 10]], 1, [0, 0, 10, 10], false, false)
        expect(info.pts[0].styleParams).toEqual({ k: 'line' })
        // 点级收集同口径
        expect(collectPointInfo(ptOf(1)).styleParams).toEqual({ k: 'line' })
    })
})

describe('跨类别接管不误伤（2026-12-07 落地，原"静态近似误伤复现"翻转）', () => {
    // 复现场景：线路链靠 'cluster' 类别赢团（scope 勾选车站团、取消车站团成员），
    // spread=cluster 接管成员点点级绘制时，实际绘制的样式来自本层——静态近似按
    // 成员自身类别 'clusterMember' 过滤会把本层参数滤掉；"参数恒参与合并"后
    // 实际生效的样式能从预期的层拿到参数
    it('线链认领 cluster 但未认领 clusterMember → 线参数对成员类别仍参与合并', () => {
        setupSave({
            lines: [createLine([1], {
                id: 11,
                staStyleChain: ['x'], staStyleChainScopes: { x: { clusterMember: false } },
                staStyleParams: { k: 'line' }
            })]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'line' })
    })
    it('组链认领 singleLine 但未认领 singlePtTransfer → 组参数对换乘类别仍参与合并', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1 })],
            lineGroups: [{
                id: 1, name: 'g1', lineType: LineType.common,
                staStyleChain: ['x'], staStyleChainScopes: { x: { singlePtTransfer: false } },
                staStyleParams: { k: 'group' }
            }]
        })
        expect(mergeLeveledStaStyleParams(ptOf(1))).toEqual({ k: 'group' })
    })
})

describe('collect 集成：styleParams = 分层预合并值', () => {
    it('collectPointInfo：线/组参数进入点级 info.styleParams', () => {
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleParams: { a: 'line' } })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleParams: { b: 'group' } }]
        })
        ptOf(1).staStyleParams = { c: 'pt' }
        expect(collectPointInfo(ptOf(1)).styleParams).toEqual({ a: 'line', b: 'group', c: 'pt' })
    })

    it('collectPointInfo：无线/组参数时 styleParams 与 pt.staStyleParams 同引用；全无 → undefined', () => {
        setupSave({ lines: [createLine([1], { id: 11 }), createLine([2], { id: 12 })] })
        ptOf(1).staStyleParams = { c: 'pt' }
        expect(collectPointInfo(ptOf(1)).styleParams).toBe(ptOf(1).staStyleParams)
        expect(collectPointInfo(ptOf(2)).styleParams).toBeUndefined()
    })

    it('collectClusterInfo：成员各自按归属合并（不同线路的成员拿到不同线参数）', () => {
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleParams: { a: 'l11' } }),
                createLine([2], { id: 12, staStyleParams: { a: 'l12' } })
            ]
        })
        const info = collectClusterInfo(
            [ptOf(1), ptOf(2)], [[0, 0], [10, 0], [10, 10]], 1, [0, 0, 10, 10], false, false)
        expect(info.pts[0].styleParams).toEqual({ a: 'l11' })
        expect(info.pts[1].styleParams).toEqual({ a: 'l12' })
    })
})

describe('决议集成：并入 unit 层口径（resolve 函数签名不动）', () => {
    const decls: StyleParamDecl[] = [
        { name: 'size', type: 'number', default: 1 },
        { name: 'gOnly', type: 'boolean', default: false, scope: 'global' },
        { name: 'uOnly', type: 'number', default: 0, scope: 'unit' }
    ]

    it('resolveStyleParams：合并值压全局、未设键落声明默认', () => {
        const r = resolveStyleParams(decls, { size: 5 }, { size: 9 })
        expect(r.size).toBe(9)
        expect(r.gOnly).toBe(false)
    })

    it("scope:'global' 忽略合并值；scope:'unit' 忽略全局值（线/组值与点值不可区分）", () => {
        const r = resolveStyleParams(decls,
            { gOnly: true, uOnly: 100 }, { gOnly: false, uOnly: 7 })
        expect(r.gOnly).toBe(true)
        expect(r.uOnly).toBe(7)
    })

    it('resolveClusterStyleParams：团内唯一取成员合并值首个有效；成员未设落全局', () => {
        const d: StyleParamDecl[] = [{ name: 'theme', type: 'color', default: '#000000' }]
        expect(resolveClusterStyleParams(d, { theme: '#111111' }, [
            { theme: '#aaaaaa' }, { theme: '#bbbbbb' }
        ]).theme).toBe('#aaaaaa')
        expect(resolveClusterStyleParams(d, { theme: '#111111' }, [
            {}, { theme: '#bbbbbb' }
        ]).theme).toBe('#bbbbbb')
        expect(resolveClusterStyleParams(d, { theme: '#111111' }, [{}, {}]).theme).toBe('#111111')
    })
})
