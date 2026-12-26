// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { validateToolUiDecls, normalizeToolValues, TOOL_UI_LIST_MAX, type ToolUiDecl } from 'aarc-core/models/cvs/recordCanvas/toolUi'

describe('validateToolUiDecls（工具 UI 声明校验）', () => {
    it('undefined/null 视为无声明', () => {
        expect(validateToolUiDecls(undefined).decls).toEqual([])
        expect(validateToolUiDecls(null).decls).toEqual([])
    })
    it('非数组报错', () => {
        expect(validateToolUiDecls({}).errors[0]).toContain('必须是数组')
    })
    it('合法三类声明全通过', () => {
        const { decls, errors } = validateToolUiDecls([
            { kind: 'param', name: 'spacing', type: 'number', default: 40, min: 10, max: 200 },
            { kind: 'action', name: 'run', label: '执行', confirm: '确认？' },
            { kind: 'list', name: 'rules', min: 1, max: 5, titleField: 'kw',
              fields: [{ name: 'kw', type: 'string', default: '' }] }
        ])
        expect(errors).toEqual([])
        expect(decls.length).toBe(3)
        expect(decls[0]).toMatchObject({ kind: 'param', name: 'spacing', default: 40 })
        expect(decls[1]).toMatchObject({ kind: 'action', name: 'run', confirm: '确认？' })
        expect(decls[2]).toMatchObject({ kind: 'list', min: 1, max: 5, titleField: 'kw' })
    })
    it('name 缺失/非法/重复逐项降级', () => {
        const { decls, errors } = validateToolUiDecls([
            { kind: 'param', name: '1bad', type: 'number', default: 1 },
            { kind: 'param', name: 'dup', type: 'number', default: 1 },
            { kind: 'action', name: 'dup' },
            { kind: 'param', type: 'number', default: 1 }
        ])
        expect(decls.length).toBe(1)
        expect(errors.length).toBe(3)
    })
    it('kind 未知/缺失报错', () => {
        const { decls, errors } = validateToolUiDecls([
            { kind: 'slider', name: 'a' },
            { name: 'b' }
        ])
        expect(decls.length).toBe(0)
        expect(errors.length).toBe(2)
    })
    it('param 项复用 styleParams 单项校验（非法 type 丢弃）', () => {
        const { decls, errors } = validateToolUiDecls([
            { kind: 'param', name: 'p', type: 'number', default: 'x' },
            { kind: 'param', name: 'q', type: 'enum', default: 'a', options: [{ value: 'b' }] }
        ])
        expect(decls.length).toBe(0)
        expect(errors.length).toBe(2)
    })
    it('list：min/max 关系与范围', () => {
        expect(validateToolUiDecls([{ kind: 'list', name: 'l', min: 5, max: 2, fields: [{ name: 'f', type: 'boolean', default: true }] }]).errors[0]).toContain('min 不能大于 max')
        expect(validateToolUiDecls([{ kind: 'list', name: 'l', min: -1, fields: [{ name: 'f', type: 'boolean', default: true }] }]).errors[0]).toContain('min 必须是')
        expect(validateToolUiDecls([{ kind: 'list', name: 'l', max: TOOL_UI_LIST_MAX + 1, fields: [{ name: 'f', type: 'boolean', default: true }] }]).errors[0]).toContain('max 必须是')
    })
    it('list：fields 空/全非法/titleField 不在字段内 均丢弃', () => {
        expect(validateToolUiDecls([{ kind: 'list', name: 'l', fields: [] }]).errors[0]).toContain('fields')
        const allBad = validateToolUiDecls([{ kind: 'list', name: 'l', fields: [{ name: 'f', type: 'nope', default: 1 }] }])
        expect(allBad.decls.length).toBe(0)
        expect(allBad.errors[0]).toContain('无有效项')
        expect(validateToolUiDecls([{ kind: 'list', name: 'l', titleField: 'zz', fields: [{ name: 'f', type: 'boolean', default: true }] }]).errors[0]).toContain('titleField')
    })
    it('list：fields 剔除 scope/clusterUnique 样式语义', () => {
        const { decls } = validateToolUiDecls([
            { kind: 'list', name: 'l', fields: [{ name: 'f', type: 'number', default: 1, scope: 'global', clusterUnique: false }] }
        ])
        expect(decls.length).toBe(1)
        expect(decls[0]).not.toHaveProperty('scope')
    })
})

describe('normalizeToolValues（值归一化）', () => {
    const decls: ToolUiDecl[] = [
        { kind: 'param', name: 'spacing', type: 'number', default: 40, min: 10, max: 200 },
        { kind: 'param', name: 'onlySta', type: 'boolean', default: true },
        { kind: 'param', name: 'mode', type: 'enum', default: 'x', options: [{ value: 'x' }, { value: 'y' }] },
        { kind: 'action', name: 'run' },
        { kind: 'list', name: 'rules', min: 1, max: 3,
          fields: [
              { name: 'kw', type: 'string', default: '', maxLength: 5 },
              { name: 'n', type: 'number', default: 1, min: 0, max: 9 }
          ] }
    ]

    it('空 raw 得到全默认值：param 取 default，list 补 min 个默认元素', () => {
        const v = normalizeToolValues(decls, undefined)
        expect(v.spacing).toBe(40)
        expect(v.onlySta).toBe(true)
        expect(v.mode).toBe('x')
        expect(v.rules).toEqual([{ kw: '', n: 1 }])
        expect(v).not.toHaveProperty('run') // action 无值
    })
    it('标量：合法取值/越界钳制/类型不符回落 default/enum 白名单', () => {
        const v = normalizeToolValues(decls, { spacing: 999, onlySta: 'yes', mode: 'z', unknown: 1 })
        expect(v.spacing).toBe(200)
        expect(v.onlySta).toBe(true)
        expect(v.mode).toBe('x')
        expect(v).not.toHaveProperty('unknown')
    })
    it('list：截断至 max、逐字段归一（未知字段丢弃、超长截断、类型不符回落）', () => {
        const v = normalizeToolValues(decls, { rules: [
            { kw: 'abcdef', n: 100, extra: 1 },
            { kw: 123, n: 'x' },
            { kw: 'c', n: 3 },
            { kw: 'd', n: 4 }
        ] })
        expect(v.rules).toEqual([
            { kw: 'abcde', n: 9 },
            { kw: '', n: 1 },
            { kw: 'c', n: 3 }
        ])
    })
    it('list：非数组 raw 按 min 补默认', () => {
        const v = normalizeToolValues(decls, { rules: 'nope' })
        expect(v.rules).toEqual([{ kw: '', n: 1 }])
    })
    it('ui 替换后旧键被丢弃', () => {
        const v = normalizeToolValues([decls[0]], { spacing: 50, rules: [{ kw: 'a', n: 1 }] })
        expect(v).toEqual({ spacing: 50 })
    })
})
