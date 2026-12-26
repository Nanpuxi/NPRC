// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { inspectSave, sanitizeSave } from 'aarc-core/models/save/saveSanitize'
import { saveSchema } from 'aarc-core/models/save/saveSchema'
import { configDefault } from 'aarc-core/models/stores/configStore'

function makeSave(): any {
    return {
        idIncre: 5,
        points: [],
        lines: [],
        cvsSize: [100, 100],
        textTags: [],
        config: {},
        meta: {},
    }
}

describe('saveSanitize', () => {
    it('干净存档应无异常，且不被修改', () => {
        const save = makeSave()
        save.points = [{ id: 1, pos: [0, 0], dir: 0, sta: 0, name: '站', nameCarpet: { width: 1 } }]
        save.lines = [{ id: 2, pts: [1], name: '', nameSub: '', color: '#fff', type: 0,
            gradient: { targetColor: '#000' }, time: { open: 2020 } }]
        save.lineStyles = [{ id: 3, layers: [{ color: '#fff', patternEmbedded: { id: 4, width: 10, height: 10 } }] }]
        save.config = { bgRefImage: { left: 1 }, pinyinConvertPresets: [{ name: 'a', convert: { rules: 'x' } }] }
        save.meta = { autoUpdateCloudSvg: { enabled: true } }
        const snapshot = JSON.stringify(save)
        expect(inspectSave(save)).toEqual([])
        expect(sanitizeSave(save)).toEqual([])
        expect(JSON.stringify(save)).toBe(snapshot)
    })

    it('应移除顶层未知字段并报告路径', () => {
        const save = makeSave()
        save.junk = 'x'
        save.junkArray = [1, 2, 3]
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual(['junk', 'junkArray'])
        expect(issues.every(i => i.action === 'removeField')).toBe(true)
        expect('junk' in save).toBe(false)
        expect('junkArray' in save).toBe(false)
        expect(save.points).toEqual([])
    })

    it('应移除数组元素内的未知字段（含 points[].key）', () => {
        const save = makeSave()
        save.points = [
            { id: 1, pos: [0, 0], dir: 0, sta: 0, key: 'evil' },
            { id: 2, pos: [0, 0], dir: 0, sta: 0 },
        ]
        const issues = sanitizeSave(save)
        expect(issues).toEqual([
            { path: 'points[0].key', action: 'removeField', detail: '不在数据结构内的字段"key"' },
        ])
        expect('key' in save.points[0]).toBe(false)
        expect(save.points[1]).toEqual({ id: 2, pos: [0, 0], dir: 0, sta: 0 })
    })

    it('应移除 config 嵌套未知字段（含 Record 值内部）', () => {
        const save = makeSave()
        save.config = {
            snapRayAnglesFoo: [1, 2, 3],
            bgRefImage: { left: 1, leftExtra: 2 },
            pinyinConvertPresets: [{ name: 'a', convert: { rules: 'x', bogus: 1 } }],
            staStyleChainScopes: { someStyle: { singleLine: false, notAScope: true } },
        }
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual([
            'config.bgRefImage.leftExtra',
            'config.pinyinConvertPresets[0].convert.bogus',
            'config.snapRayAnglesFoo',
            'config.staStyleChainScopes.someStyle.notAScope',
        ])
        expect(save.config.bgRefImage).toEqual({ left: 1 })
        expect(save.config.pinyinConvertPresets[0].convert).toEqual({ rules: 'x' })
        expect(save.config.staStyleChainScopes.someStyle).toEqual({ singleLine: false })
    })

    it('应保留任意键 Record 的合法键值（按线路配置等）', () => {
        const save = makeSave()
        save.points = [{ id: 1, pos: [0, 0], dir: 0, sta: 0,
            runningDirPerLine: { 100: 1 },
            staNumberPerLine: { 100: '01' },
            staNumberSkipPerLine: { 100: true },
            staStyleChainSpread: { 100: 'off' },
            turnRadiusPerLine: { 100: { corner: 10, weird: 1 } },
            staStyleChainScopes: { 100: { cluster: true } },
        }]
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path)).toEqual(['points[0].turnRadiusPerLine.100.weird'])
        expect(save.points[0].runningDirPerLine).toEqual({ 100: 1 })
        expect(save.points[0].staStyleChainScopes).toEqual({ 100: { cluster: true } })
        expect(save.points[0].turnRadiusPerLine).toEqual({ 100: { corner: 10 } })
    })

    it('应移除 pts 长度异常的 pointLinks 条目并保留正常条目', () => {
        const save = makeSave()
        save.pointLinks = [
            { pts: [1, 2], type: 0 },
            { pts: [1, 2, 3], type: 0 },
            { pts: [1], type: 0 },
            { pts: ['a', 'b'], type: 0 },
            { type: 0 },
        ]
        const issues = sanitizeSave(save)
        expect(issues).toHaveLength(4)
        expect(issues.every(i => i.action === 'removeElement')).toBe(true)
        expect(issues[0].path).toBe('pointLinks[1]')
        expect(save.pointLinks).toEqual([{ pts: [1, 2], type: 0 }])
    })

    it('inspectSave（dry run）不应修改存档', () => {
        const save = makeSave()
        save.points = [{ id: 1, pos: [0, 0], dir: 0, sta: 0, key: 'evil' }]
        save.pointLinks = [{ pts: [1, 2, 3], type: 0 }]
        save.unknownArr = [1, 2, 3]
        const snapshot = JSON.stringify(save)
        const issues = inspectSave(save)
        expect(issues.map(i => i.path).sort()).toEqual(['pointLinks[0]', 'points[0].key', 'unknownArr'])
        expect(JSON.stringify(save)).toBe(snapshot)
    })

    it('应覆盖 lineGroup / slice / textTag / 资源等元素的字段白名单', () => {
        const save = makeSave()
        save.lineGroups = [{ id: 1, lineType: 0, staStylePriority: 2, bogus: 1 }]
        save.styleSlices = [{ id: 1, line: 1, fromPt: 1, toPt: 2, style: 3, bogus: 1 }]
        save.timeSlices = [{ id: 1, line: 1, fromPt: 1, toPt: 2, time: { open: 1 }, bogus: 1 }]
        save.textTags = [{ id: 1, pos: [0, 0], textOp: { size: 1, color: '#fff', fake: 1 }, bogus: 1 }]
        save.staStyles = [{ id: 1, code: '', bogus: 1 }]
        save.tagStyles = [{ id: 1, code: '', bogus: 1 }]
        save.patterns = [{ id: 1, width: 1, height: 1, grid: { width: 1, bogus: 1 }, bogus: 1 }]
        save.dataSources = [{ id: 1, url: '', type: 'lineStyles', bogus: 1 }]
        save.selectionGroups = [{ id: 1, ptIds: [], tagIds: [], bogus: 1 }]
        save.textTagIcons = [{ id: 1, bogus: 1 }]
        save.cvsSize = [100, 100]
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual([
            'dataSources[0].bogus',
            'lineGroups[0].bogus',
            'patterns[0].bogus',
            'patterns[0].grid.bogus',
            'staStyles[0].bogus',
            'styleSlices[0].bogus',
            'tagStyles[0].bogus',
            'textTagIcons[0].bogus',
            'textTags[0].bogus',
            'textTags[0].textOp.fake',
            'timeSlices[0].bogus',
            'selectionGroups[0].bogus',
        ].sort())
    })

    it('saveSchema 顶层白名单应与 Save 接口字段保持一致', () => {
        const props = Object.keys((saveSchema as { props: Record<string, unknown> }).props).sort()
        expect(props).toEqual([
            'config', 'customTools', 'cvsSize', 'dataSources', 'idIncre', 'lineGroups', 'lineStyles', 'lines',
            'meta', 'patterns', 'pointLinks', 'points', 'selectionGroups', 'staStyles', 'styleSlices',
            'tagStyles', 'textTagIcons', 'textTags', 'timeSlices',
        ])
    })

    it('saveSchema 的 config 白名单应与 configDefault 键完全一致', () => {
        // configDefault 必拥有 Config 的全部字段（config.ts 约定），是白名单的权威对照
        const configNode = (saveSchema as { props: Record<string, any> }).props.config
        const configProps = Object.keys((configNode as { props: Record<string, unknown> }).props).sort()
        expect(configProps).toEqual(Object.keys(configDefault).sort())
    })

    it('满配存档（所有类型全部合法字段，含全部 Record 键形态）应无异常且不被修改', () => {
        const save: any = {
            idIncre: 100,
            cvsSize: [100, 100],
            points: [{
                id: 1, pos: [0, 0], dir: 0, sta: 1,
                runningDirPerLine: { 10: 1 },
                staNumberPerLine: { 10: '01' },
                staNumberSkipPerLine: { 10: true },
                name: '站', nameS: 'S',
                pinyinConvertPreset: null,
                nameP: [1, 2], nameSize: 12, nameSSize: 10,
                nameAngle: 0, nameScaleX: 1, nameScaleY: 1, nameSScaleX: 1, nameSScaleY: 1,
                anchorX: 0, anchorY: 0,
                nameCarpet: { width: 1, color: '#fff', opacity: 0.8 },
                noLeader: false, free: false, noCluster: false,
                staStyleParams: { param: 1 },
                staStyleChain: ['a'],
                staStyleChainScopes: { a: { singleLine: true, singlePtTransfer: true, cluster: true, clusterMember: true } },
                staStyleChainSpread: { a: 'off' },
                turnRadiusPerLine: { 10: { corner: 1, segHead: 1, segTail: 1 } },
            }],
            pointLinks: [{ pts: [1, 1], type: 0 }],
            lines: [{
                id: 10, pts: [1], name: '', nameSub: '', nameShort: '',
                color: '#fff', colorPre: 0, group: 0, width: 5,
                ptNameSize: 12, ptNameSSize: 10, ptNameSnapSize: 8, ptSize: 4, ptSnapSize: 4,
                type: 0, isFilled: false, style: 0, tagTextColor: '#fff', zIndex: 0, parent: null,
                gradient: { targetColor: '#000', targetLine: null, angle: 0, range: [0, 1] },
                isFake: false, carpet: false, carpetWidth: 1, carpetOpacity: 1,
                terrainSmooth: 'offIfAll',
                time: { propose: 1, construct: 2, open: 3, suspend: [[4, 5]], abandon: 6 },
                cap: 'round', locked: false,
                staStyleChain: ['a'],
                staStyleChainScopes: { a: { singleLine: true } },
                staStyleChainSpread: { a: 'cluster' },
                staStylePriority: 0,
                staStyleParams: { p: true },
            }],
            lineStyles: [{
                id: 20, name: '', noBase: false,
                layers: [{
                    color: '#fff', colorMode: 'fixed', width: 1, opacity: 1, dash: '', cap: 'round', pattern: 0,
                    patternEmbedded: {
                        id: 21, name: '', width: 10, height: 10,
                        grid: { width: 4, color: '#000', opacity: 1, horizontal: true, vertical: true,
                            rise27: true, rise45: true, rise63: true, fall27: true, fall45: true, fall63: true },
                    },
                }],
            }],
            lineGroups: [{
                id: 30, name: '', lineType: 0,
                staStyleChain: ['a'], staStyleChainScopes: { a: { cluster: true } },
                staStyleChainSpread: { a: 'link' }, staStylePriority: 0, staStyleParams: { p: 'x' },
            }],
            styleSlices: [{ id: 40, line: 10, fromPt: 1, toPt: 1, style: 0 }],
            timeSlices: [{ id: 41, line: 10, fromPt: 1, toPt: 1, time: { open: 1 } }],
            textTags: [{
                id: 50, pos: [0, 0], forId: 10, text: '', textS: '', pinyinConvertPreset: 'a',
                textOp: { size: 12, color: '#fff', font: '', weight: '', style: '' },
                textSOp: { size: 10, color: '#fff' },
                padding: 0, textAlign: null, width: 100, anchorX: 0, anchorY: 0,
                dropCap: false, dropCapLength: 0, icon: 0, opacity: 1, angle: 0,
                carpet: false, carpetWidth: 1, carpetOpacity: 1, sunken: false, zIndex: 0,
                tagStyleParams: { p: 1 },
            }],
            textTagIcons: [{ id: 60, name: '', url: '', width: 10 }],
            staStyles: [{ id: 70, name: '', code: '', copyrightOwner: '', license: '', caveats: '', summary: '', description: '' }],
            tagStyles: [{ id: 71, name: '', code: '', copyrightOwner: '', license: '', caveats: '', summary: '', description: '' }],
            patterns: [{ id: 80, name: '', width: 10, height: 10, grid: { width: 4, color: '#000' } }],
            dataSources: [{ id: 90, name: '', url: '', type: 'lineStyles', autoUpdate: false, overwriteSameName: false }],
            selectionGroups: [{ id: 91, name: '', ptIds: [1], tagIds: [50] }],
            config: {
                bgColor: '#fff',
                bgRefImage: { url: '', export: false, opacity: 1, left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 },
                lineWidth: 5, lineCarpetWiden: 0, lineCarpet: false, lineCarpetOpacity: 1,
                terrainSmooth: true, terrainSmoothCarpet: false, terrainSmoothCarpetWiden: 0, terrainSmoothCarpetOpacity: 1,
                lineTurnAreaRadius: 10, lineTurn45Ratio: 1, lineTurn135Ratio: 1,
                lineWidthMapped: {
                    '5': { staSize: 1, staNameSize: 1, staNameSSize: 1, staSnapSize: 1, staNameSnapSize: 1 },
                    '6': undefined,
                },
                lineExtensionHandleLengthVert: '200', lineExtensionHandleLengthInc: '200',
                ptBareSize: 4, ptBareLineWidth: 1, ptBareLineColor: '#fff', ptBareLineColorSelected: '#fff',
                ptStaSize: 6, ptStaLineWidth: 1, ptStaFillColor: '#fff', ptStaExchangeLineColor: '#fff',
                staStyleChain: ['a'],
                staStyleChainScopes: { a: { singleLine: true } },
                staStyleChainSpread: { a: 'off' },
                lineGroupDefault: {
                    staStyleChain: ['a'],
                    staStyleChainScopes: { a: { cluster: true } },
                    staStyleChainSpread: { a: 'off' },
                    staStylePriority: 0,
                    staStyleParams: { p: 1 },
                },
                tagStyleChain: ['a'],
                staStyleParams: { a: { p: 1 } },
                tagStyleParams: { a: { p: true } },
                staNameFontSize: 12, staNameFont: '', staNameFontWeight: '', staNameFontStyle: '', staNameRowHeight: 1, staNameColor: '#fff',
                staNameSubFontSize: 10, staNameSubFont: '', staNameSubFontWeight: '', staNameSubFontStyle: '', staNameSubRowHeight: 1, staNameSubColor: '#fff',
                staNameCarpet: { width: 1, color: '#fff', opacity: 1 },
                gridMainLineColor: '#fff', gridSubLineColor: '#fff',
                clickPtThrs: 5, clickLineThrs: 5,
                cursorSize: 5, cursorLineWidth: 1,
                snapOctaClingPtPtDist: 5, snapOctaClingPtNameDist: 5, snapOctaRayPtPtThrs: 5, snapOctaClingPtPtThrs: 5,
                snapOctaClingPtNameThrs: 5, snapOctaRayPtNameThrs: 5, snapGridThrs: 5,
                snapRayAngles: ['0'], snapRayAnglesForFree: ['0'], freePtClusterMode: 'loose',
                colorPresetArea: '#fff', colorPresetWater: '#fff', colorPresetGreenland: '#fff', colorPresetIsland: '#fff',
                textTagFont: '', textTagFontStyle: '', textTagFontWeight: '', textTagFontSizeBase: 12, textTagFontColorHex: '#fff', textTagRowHeightBase: 1,
                textTagSubFont: '', textTagSubFontStyle: '', textTagSubFontWeight: '', textTagSubFontSizeBase: 10, textTagSubFontColorHex: '#fff', textTagSubRowHeightBase: 1,
                textTagPlain: { padding: 0, fontSize: 12, subFontSize: 10, textAlign: 0, anchorX: 0, anchorY: 0, width: 100, edgeAnchorOutsidePadding: false },
                textTagForLine: { padding: 0 },
                textTagCarpet: false, textTagCarpetWidth: 1, textTagCarpetOpacity: 1,
                textTagForLineDropCap: false, textTagForLineDropCapDetect: 'classic',
                textTagForTerrain: { padding: 0 },
                pinyinConvert: { rules: '', caseType: 0, variantType: 0, spaceBetweenChars: true, spaceBetweenMixed: true, uStyle: 2, ueStyle: 0 },
                pinyinConvertPresets: [{ name: 'a', convert: { rules: '' } }],
                configVersion: 1,
            },
            meta: {
                lineStylesVersion: 1, textTagIconsVersion: 1, patternsVersion: 1, dataSourcesVersion: 1,
                chatEnabled: false, collabEnabled: false, autoUpdateCloudSvg: { enabled: false },
            },
        }
        expect(inspectSave(save)).toEqual([])
        const snapshot = JSON.stringify(save)
        expect(sanitizeSave(save)).toEqual([])
        expect(JSON.stringify(save)).toBe(snapshot)
    })

    it('应覆盖 line 子对象（gradient/time）、lineStyle 层、textSOp 的未知键', () => {
        const save = makeSave()
        save.lines = [{ id: 1, pts: [], name: '', nameSub: '', color: '', type: 0,
            gradient: { angle: 0, bogus: 1 }, time: { open: 1, bogus: 1 } }]
        save.lineStyles = [{ id: 2, layers: [{ color: '#fff', bogus: 1 }] }]
        save.textTags = [{ id: 3, pos: [0, 0], textSOp: { size: 1, bogus: 1 } }]
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual([
            'lineStyles[0].layers[0].bogus',
            'lines[0].gradient.bogus',
            'lines[0].time.bogus',
            'textTags[0].textSOp.bogus',
        ].sort())
        expect(save.lines[0].gradient).toEqual({ angle: 0 })
        expect(save.lines[0].time).toEqual({ open: 1 })
        expect(save.lineStyles[0].layers[0]).toEqual({ color: '#fff' })
        expect(save.textTags[0].textSOp).toEqual({ size: 1 })
    })

    it('应覆盖 config 剩余嵌套对象（lineGroupDefault/textTagPerType/staNameCarpet）与 Record 类的未知键', () => {
        const save = makeSave()
        save.config = {
            lineGroupDefault: {
                staStylePriority: 1, bogus: 1,
                staStyleChainScopes: { s: { cluster: true, notAScope: 1 } },
            },
            lineWidthMapped: { '5': { staSize: 1, bogus: 1 }, '6': undefined, '7': null },
            textTagPlain: { padding: 0, bogus: 1 },
            textTagForLine: { bogus: 1 },
            textTagForTerrain: { bogus: 1 },
            staNameCarpet: { width: 1, bogus: 1 },
            staStyleChainScopes: { s: { singleLine: true, bogus: 1 } },
            // leaf 类 Record（任意层级嵌套都整体保留）
            staStyleParams: { a: { p: 1, deep: { anything: true } } },
            tagStyleParams: { a: { p: 1 } },
        }
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual([
            'config.lineGroupDefault.bogus',
            'config.lineGroupDefault.staStyleChainScopes.s.notAScope',
            'config.lineWidthMapped.5.bogus',
            'config.staNameCarpet.bogus',
            'config.staStyleChainScopes.s.bogus',
            'config.textTagForLine.bogus',
            'config.textTagForTerrain.bogus',
            'config.textTagPlain.bogus',
        ].sort())
        // undefined/null 值的 Record 键容忍保留；合法键值保留
        expect(save.config.lineWidthMapped).toEqual({ '5': { staSize: 1 }, '6': undefined, '7': null })
        expect(save.config.staStyleParams).toEqual({ a: { p: 1, deep: { anything: true } } })
        expect(save.config.lineGroupDefault).toEqual({
            staStylePriority: 1,
            staStyleChainScopes: { s: { cluster: true } },
        })
    })

    it('应覆盖 meta 及 meta.autoUpdateCloudSvg 的未知键', () => {
        const save = makeSave()
        save.meta = { chatEnabled: false, bogus: 1, autoUpdateCloudSvg: { enabled: true, bogus: 1 } }
        const issues = sanitizeSave(save)
        expect(issues.map(i => i.path).sort()).toEqual(['meta.autoUpdateCloudSvg.bogus', 'meta.bogus'].sort())
        expect(save.meta).toEqual({ chatEnabled: false, autoUpdateCloudSvg: { enabled: true } })
    })

    it('未知字段的深层子树应整体清除，且只报告顶层键', () => {
        const save = makeSave()
        save.junkTree = { a: { b: [1, 2, 3] }, c: 'x' }
        const issues = sanitizeSave(save)
        expect(issues).toEqual([
            { path: 'junkTree', action: 'removeField', detail: '不在数据结构内的字段"junkTree"' },
        ])
        expect('junkTree' in save).toBe(false)
    })

    it('应容忍数组中的 null/非对象元素', () => {
        const save = makeSave()
        save.points = [null, 42, 'x', { id: 1, pos: [0, 0], key: 'evil' }]
        const issues = sanitizeSave(save)
        expect(issues).toEqual([
            { path: 'points[3].key', action: 'removeField', detail: '不在数据结构内的字段"key"' },
        ])
        expect(save.points[3]).toEqual({ id: 1, pos: [0, 0] })
    })
})
