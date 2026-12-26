// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import {
    resolveClusterStyleParams, resolveStyleParams, validateStyleParamDecls,
    STYLE_PARAM_DECL_LIMIT, STYLE_PARAM_STRING_MAX
} from 'aarc-core/models/cvs/recordCanvas/params'

/**
 * 样式参数机制层（docs/diy-style-params/README.md，批次 A）：
 * 声明校验（逐项降级）与三层决议（单元级 ?? 全局 ?? 默认值，逐类型钳制）。
 */

describe('validateStyleParamDecls：声明校验', () => {
    it('undefined/null/空数组 → 空声明无错误；非数组 → 错误', () => {
        expect(validateStyleParamDecls(undefined)).toEqual({ decls: [], errors: [] })
        expect(validateStyleParamDecls(null)).toEqual({ decls: [], errors: [] })
        expect(validateStyleParamDecls([])).toEqual({ decls: [], errors: [] })
        const r = validateStyleParamDecls({ name: 'x' })
        expect(r.decls).toEqual([])
        expect(r.errors.length).toBe(1)
    })

    it('五种类型全量合法声明原样通过', () => {
        const raw = [
            { name: 'size', label: '尺寸', description: '角标尺寸', type: 'number', default: 6, min: 0, max: 30, step: 0.5 },
            { name: 'ring', type: 'boolean', default: true },
            { name: 'color', type: 'color', default: '#e02020' },
            { name: 'shape', type: 'enum', default: 'circle', options: [{ value: 'circle', label: '圆' }, { value: 'square' }] },
            { name: 'motto', type: 'string', default: 'hi', maxLength: 100, scope: 'global' }
        ]
        const { decls, errors } = validateStyleParamDecls(raw)
        expect(errors).toEqual([])
        expect(decls).toHaveLength(5)
        expect(decls[0]).toMatchObject({ name: 'size', type: 'number', min: 0, max: 30 })
        expect(decls[4]).toMatchObject({ name: 'motto', type: 'string', scope: 'global' })
    })

    it('name 非法/重复 → 该项丢弃，其余保留', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: '1bad', type: 'boolean', default: true },
            { name: '', type: 'boolean', default: true },
            { name: 'ok', type: 'boolean', default: true },
            { name: 'ok', type: 'boolean', default: false }
        ])
        expect(decls.map(d => d.name)).toEqual(['ok'])
        expect(errors).toHaveLength(3)
    })

    it('number：default 非有限 / min>max / step 非法 → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'number', default: NaN },
            { name: 'b', type: 'number', default: Infinity },
            { name: 'c', type: 'number', default: 1, min: 5, max: 2 },
            { name: 'd', type: 'number', default: 1, step: 0 },
            { name: 'e', type: 'number', default: 1, min: '0' }
        ])
        expect(decls).toEqual([])
        expect(errors).toHaveLength(5)
    })

    it('boolean/color/string：default 类型不符 → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'boolean', default: 1 },
            { name: 'b', type: 'color', default: 123 },
            { name: 'c', type: 'string', default: true }
        ])
        expect(decls).toEqual([])
        expect(errors).toHaveLength(3)
    })

    it('enum：options 空/重复值/非法项/default 不在 options → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'enum', default: 'x', options: [] },
            { name: 'b', type: 'enum', default: 'x', options: [{ value: 'x' }, { value: 'x' }] },
            { name: 'c', type: 'enum', default: 'x', options: [{ value: 1 }] },
            { name: 'd', type: 'enum', default: 'y', options: [{ value: 'x' }] },
            { name: 'e', type: 'enum', default: 'x', options: [{ value: 'x', label: 1 }] }
        ])
        expect(decls).toEqual([])
        expect(errors).toHaveLength(5)
    })

    it('string：maxLength 越界/default 超长 → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'string', default: '', maxLength: 0 },
            { name: 'b', type: 'string', default: '', maxLength: STYLE_PARAM_STRING_MAX + 1 },
            { name: 'c', type: 'string', default: 'abc', maxLength: 2 },
            { name: 'd', type: 'string', default: 'x'.repeat(STYLE_PARAM_STRING_MAX + 1) }
        ])
        expect(decls).toEqual([])
        expect(errors).toHaveLength(4)
    })

    it('scope 非法 / label 超长 / 非对象项 → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'boolean', default: true, scope: 'everywhere' },
            { name: 'b', type: 'boolean', default: true, label: 'x'.repeat(201) },
            'not-an-object',
            { name: 'ok', type: 'boolean', default: false }
        ])
        expect(decls.map(d => d.name)).toEqual(['ok'])
        expect(errors).toHaveLength(3)
    })

    it('clusterUnique：缺省通过（undefined），布尔值原样保留，非布尔 → 丢弃', () => {
        const { decls, errors } = validateStyleParamDecls([
            { name: 'a', type: 'boolean', default: true },
            { name: 'b', type: 'boolean', default: true, clusterUnique: true },
            { name: 'c', type: 'boolean', default: true, clusterUnique: false },
            { name: 'd', type: 'boolean', default: true, clusterUnique: 'yes' }
        ])
        expect(decls.map(d => [d.name, d.clusterUnique])).toEqual([
            ['a', undefined], ['b', true], ['c', false]
        ])
        expect(errors).toHaveLength(1)
    })

    it('超过声明条数上限的项被丢弃', () => {
        const raw = Array.from({ length: STYLE_PARAM_DECL_LIMIT + 3 }, (_, i) => ({
            name: `p${i}`, type: 'boolean', default: false
        }))
        const { decls, errors } = validateStyleParamDecls(raw)
        expect(decls).toHaveLength(STYLE_PARAM_DECL_LIMIT)
        expect(errors).toHaveLength(3)
    })
})

describe('resolveStyleParams：三层决议', () => {
    const decls = validateStyleParamDecls([
        { name: 'size', type: 'number', default: 6, min: 0, max: 30 },
        { name: 'ring', type: 'boolean', default: true },
        { name: 'color', type: 'color', default: '#e02020' },
        { name: 'shape', type: 'enum', default: 'circle', options: [{ value: 'circle' }, { value: 'square' }] },
        { name: 'motto', type: 'string', default: 'hi', maxLength: 5 }
    ]).decls

    it('单元级覆盖 > 全局值 > 声明默认值', () => {
        const allDefault = resolveStyleParams(decls, undefined, undefined)
        expect(allDefault).toEqual({ size: 6, ring: true, color: '#e02020', shape: 'circle', motto: 'hi' })
        const withGlobal = resolveStyleParams(decls, { size: 10, shape: 'square' }, undefined)
        expect(withGlobal).toEqual({ size: 10, ring: true, color: '#e02020', shape: 'square', motto: 'hi' })
        const withUnit = resolveStyleParams(decls, { size: 10, shape: 'square' }, { size: 20 })
        expect(withUnit.size).toBe(20)
        expect(withUnit.shape).toBe('square')
    })

    it('scope 过滤：global 忽略单元级、unit 忽略全局值', () => {
        const scoped = validateStyleParamDecls([
            { name: 'g', type: 'number', default: 1, scope: 'global' },
            { name: 'u', type: 'number', default: 2, scope: 'unit' },
            { name: 'b', type: 'number', default: 3 }
        ]).decls
        const r = resolveStyleParams(scoped, { g: 10, u: 20, b: 30 }, { g: 100, u: 200, b: 300 })
        expect(r).toEqual({ g: 10, u: 200, b: 300 })
    })

    it('未声明的键被丢弃；输出键顺序 = 声明顺序（JSON 稳定）', () => {
        const r = resolveStyleParams(decls, { unknown: 1, motto: 'zz' }, { alsoUnknown: true })
        expect(Object.keys(r)).toEqual(['size', 'ring', 'color', 'shape', 'motto'])
        expect(r.motto).toBe('zz')
        expect('unknown' in r).toBe(false)
        expect('alsoUnknown' in r).toBe(false)
    })

    it('逐类型钳制与无效值落层：类型无效视为该层未设置、number 越界钳区间', () => {
        const r = resolveStyleParams(decls, {
            size: 99, ring: 'yes', color: 42, shape: 'triangle'
        } as never, { size: NaN } as never)
        expect(r.size).toBe(30)        // 单元级 NaN 无效 → 落到全局 99 → 钳到 max 30
        expect(r.ring).toBe(true)      // 全局 'yes' 类型无效 → 声明默认值
        expect(r.color).toBe('#e02020')
        expect(r.shape).toBe('circle') // 'triangle' 不在 options → 声明默认值
        const neg = resolveStyleParams(decls, { size: -5 }, undefined)
        expect(neg.size).toBe(0)       // 钳到 min
    })

    it('string：超长截断到 maxLength，未声明 maxLength 用机制上限', () => {
        expect(resolveStyleParams(decls, { motto: '123456789' }, undefined).motto).toBe('12345')
        const noCap = validateStyleParamDecls([{ name: 's', type: 'string', default: '' }]).decls
        expect(resolveStyleParams(noCap, { s: 'x'.repeat(STYLE_PARAM_STRING_MAX + 10) }, undefined).s)
            .toHaveLength(STYLE_PARAM_STRING_MAX)
        expect(resolveStyleParams(decls, { motto: 1 } as never, undefined).motto).toBe('hi')
    })

    it('decls 为 undefined → 空对象（未声明参数的样式零开销）', () => {
        expect(resolveStyleParams(undefined, { a: 1 }, { a: 2 })).toEqual({})
    })
})

describe('resolveClusterStyleParams：团级决议（clusterUnique）', () => {
    const decls = validateStyleParamDecls([
        { name: 'size', type: 'number', default: 1, min: 0.5, max: 2 },
        { name: 'ring', type: 'boolean', default: true },
        { name: 'multi', type: 'string', default: '', clusterUnique: false },
        { name: 'gOnly', type: 'number', default: 9, scope: 'global' }
    ]).decls

    it('clusterUnique（缺省）：成员覆盖首个有效值 > 全局值 > 声明默认', () => {
        expect(resolveClusterStyleParams(decls, undefined, []))
            .toEqual({ size: 1, ring: true, multi: '', gOnly: 9 })
        // 首个有效值：按传入顺序取第一个类型合法的成员值
        const r = resolveClusterStyleParams(decls, { size: 2 }, [
            { size: 1.5, ring: false },
            { size: 0.5 }
        ])
        expect(r.size).toBe(1.5)
        expect(r.ring).toBe(false)
        // 前面的成员值无效 → 落到后面成员
        expect(resolveClusterStyleParams(decls, undefined, [{ size: NaN }, { size: 0.5 }]).size).toBe(0.5)
        // 成员都没设置 → 全局值；成员列表为空/undefined 成员也安全
        expect(resolveClusterStyleParams(decls, { size: 2 }, [undefined, {}]).size).toBe(2)
        // number 越界钳制照常
        expect(resolveClusterStyleParams(decls, undefined, [{ size: 99 }]).size).toBe(2)
    })

    it('clusterUnique: false：忽略成员覆盖，只看全局值（脚本自行聚合）', () => {
        const r = resolveClusterStyleParams(decls, { multi: '全局' }, [{ multi: '成员' }])
        expect(r.multi).toBe('全局')
        expect(resolveClusterStyleParams(decls, undefined, [{ multi: '成员' }]).multi).toBe('')
    })

    it('scope 过滤与团级聚合的叠加：global 声明忽略成员值', () => {
        const r = resolveClusterStyleParams(decls, { gOnly: 8 }, [{ gOnly: 1 }])
        expect(r.gOnly).toBe(8)
    })

    it('decls 为 undefined → 空对象；输出键顺序 = 声明顺序', () => {
        expect(resolveClusterStyleParams(undefined, { a: 1 }, [{ a: 2 }])).toEqual({})
        expect(Object.keys(resolveClusterStyleParams(decls, undefined, [])))
            .toEqual(['size', 'ring', 'multi', 'gOnly'])
    })
})
