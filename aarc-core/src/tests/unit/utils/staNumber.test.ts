// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { staNumberOrderPtIds, formatStaNumber, assignStaNumbers } from 'aarc-core/utils/lineUtils/staNumber'

describe('staNumberOrderPtIds：参与编号的点顺序', () => {
    it('普通线路保持原顺序（含中途重复点）', () => {
        expect(staNumberOrderPtIds([1, 2, 3])).toEqual([1, 2, 3])
        expect(staNumberOrderPtIds([1, 2, 1, 3])).toEqual([1, 2, 1, 3])
    })
    it('环线闭合点仅开头出现一次', () => {
        expect(staNumberOrderPtIds([1, 2, 3, 1])).toEqual([1, 2, 3])
    })
})

describe('formatStaNumber：编号字符串（示例：基准B、朝C、起始1、补0 → A=-01、B=01、C=02）', () => {
    it('非负侧 = 起始值 + 步数，负侧 = 步数本身', () => {
        // 基准 B（offset 0）、正方向朝 C（next）
        expect(formatStaNumber(-1, 1, true)).toBe('-01')   // A
        expect(formatStaNumber(0, 1, true)).toBe('01')     // B
        expect(formatStaNumber(1, 1, true)).toBe('02')     // C
        expect(formatStaNumber(2, 1, true)).toBe('03')     // D
    })
    it('起始值 0 时基准为 00/0', () => {
        expect(formatStaNumber(0, 0, true)).toBe('00')
        expect(formatStaNumber(1, 0, true)).toBe('01')
        expect(formatStaNumber(-1, 0, true)).toBe('-01')
    })
    it('不补0时输出原始数字', () => {
        expect(formatStaNumber(-1, 1, false)).toBe('-1')
        expect(formatStaNumber(0, 1, false)).toBe('1')
        expect(formatStaNumber(9, 0, false)).toBe('9')
        expect(formatStaNumber(10, 0, true)).toBe('10')
    })
})

describe('assignStaNumbers：全线编号分配', () => {
    const pts = (skips: number[] = []) => [1, 2, 3, 4].map(ptId => ({ ptId, skip: skips.includes(ptId) }))
    const byId = (res: { ptId: number, num: string }[]) => Object.fromEntries(res.map(r => [r.ptId, r.num]))

    it('示例：基准B(2)、朝C(next)、起始1、补0 → A=-01、B=01、C=02、D=03', () => {
        expect(byId(assignStaNumbers(pts(), 1, 'next', 1, true)))
            .toEqual({ 1: '-01', 2: '01', 3: '02', 4: '03' })
    })
    it('正数方向朝 prev 时序号向序号减小方向递增', () => {
        expect(byId(assignStaNumbers(pts(), 1, 'prev', 1, true)))
            .toEqual({ 1: '02', 2: '01', 3: '-01', 4: '-02' })
    })
    it('跳过的站不分配编号，也不占序号（其后各站前移）', () => {
        expect(byId(assignStaNumbers(pts([3]), 1, 'next', 1, true)))
            .toEqual({ 1: '-01', 2: '01', 4: '02' })
        expect(byId(assignStaNumbers(pts([1]), 1, 'next', 0, false)))
            .toEqual({ 2: '0', 3: '1', 4: '2' })
    })
    it('基准自身被跳过时仍锚定序号（offset 0 位置），但不分配编号', () => {
        expect(byId(assignStaNumbers(pts([2]), 1, 'next', 1, true)))
            .toEqual({ 1: '-01', 3: '02', 4: '03' })
    })
    it('基准索引非法时返回空', () => {
        expect(assignStaNumbers(pts(), -1, 'next', 1, true)).toEqual([])
        expect(assignStaNumbers(pts(), 4, 'next', 1, true)).toEqual([])
    })
})
