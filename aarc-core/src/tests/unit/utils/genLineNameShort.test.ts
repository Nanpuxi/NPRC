// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { genLineNameShort } from 'aarc-core/utils/lineUtils/genLineNameShort'

describe('genLineNameShort：由线路名生成线路简称', () => {
    it('取开头的字母/数字部分', () => {
        expect(genLineNameShort('1号线')).toBe('1')
        expect(genLineNameShort('Line2环线')).toBe('Lin')
        expect(genLineNameShort('A12路')).toBe('A12')
    })
    it('开头连续字母/数字超过3字符时截断到3字符', () => {
        expect(genLineNameShort('ABC地铁')).toBe('ABC')
        expect(genLineNameShort('ABCD线')).toBe('ABC')
        expect(genLineNameShort('1234路')).toBe('123')
    })
    it('开头没有字母/数字时只取第一个字符', () => {
        expect(genLineNameShort('环线')).toBe('环')
        expect(genLineNameShort('（1号线）')).toBe('（')
    })
    it('空名称返回空串', () => {
        expect(genLineNameShort('')).toBe('')
    })
    it('padSingleDigit：结果为单个数字时前面补0', () => {
        expect(genLineNameShort('2号线', true)).toBe('02')
        expect(genLineNameShort('10号线', true)).toBe('10')
        expect(genLineNameShort('A线', true)).toBe('A')
        expect(genLineNameShort('环线', true)).toBe('环')
        expect(genLineNameShort('2号线')).toBe('2')
    })
})
