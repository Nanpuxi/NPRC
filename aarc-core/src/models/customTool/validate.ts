// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { ControlPointDir, ControlPointSta, LineType } from "aarc-core/models/save"
import { ToolFilePayload, TOOL_SELECT_MAX } from "./types"

/**
 * 自定义工具的不可信输出校验（docs/diy-custom-tool/README.md §5.2/§5.3）。
 * saveOps：v1 白名单仅限按 id 寻址的 update 类（patch 字段白名单 + 逐字段校验），
 * 任一非法即整体拒绝（应用必须原子，不部分应用）。
 */

export type ToolSaveOpTarget = 'point' | 'line' | 'lineGroup' | 'textTag'

export interface ToolSaveOp {
    op: 'update'
    target: ToolSaveOpTarget
    id: number
    /** 字段白名单内的纯 JSON 值 */
    patch: Record<string, unknown>
}

/** 单次应用的操作数上限（防失控脚本批量重写） */
export const TOOL_SAVE_OPS_LIMIT = 5000

type FieldValidator =
    | { t: 'coord' }
    | { t: 'num', min?: number, max?: number, int?: boolean }
    | { t: 'str', max: number, nullable?: boolean }
    | { t: 'bool' }
    | { t: 'enum', values: readonly number[] }

const pointPatch: Record<string, FieldValidator> = {
    pos: { t: 'coord' },
    dir: { t: 'enum', values: [ControlPointDir.vertical, ControlPointDir.incline] },
    sta: { t: 'enum', values: [ControlPointSta.plain, ControlPointSta.sta] },
    free: { t: 'bool' },
    name: { t: 'str', max: 100, nullable: true },
    nameS: { t: 'str', max: 100, nullable: true },
    nameP: { t: 'coord' },
    nameSize: { t: 'num', min: 0, max: 99 },
    nameSSize: { t: 'num', min: 0, max: 99 },
    nameAngle: { t: 'num', min: -Math.PI * 2, max: Math.PI * 2 },
    noLeader: { t: 'bool' },
    noCluster: { t: 'bool' },
    anchorX: { t: 'num', min: -1, max: 1 },
    anchorY: { t: 'num', min: -1, max: 1 },
    pinyinConvertPreset: { t: 'str', max: 64, nullable: true }
}

const linePatch: Record<string, FieldValidator> = {
    name: { t: 'str', max: 100 },
    nameSub: { t: 'str', max: 100 },
    nameShort: { t: 'str', max: 32, nullable: true },
    color: { t: 'str', max: 32 },
    width: { t: 'num', min: 0.1, max: 20 },
    ptNameSize: { t: 'num', min: 0, max: 99 },
    ptNameSSize: { t: 'num', min: 0, max: 99 },
    ptSize: { t: 'num', min: 0, max: 99 },
    type: { t: 'enum', values: [LineType.common, LineType.terrain] },
    tagTextColor: { t: 'str', max: 32, nullable: true },
    zIndex: { t: 'num', int: true },
    carpet: { t: 'bool' },
    carpetWidth: { t: 'num', min: 0, max: 50 },
    carpetOpacity: { t: 'num', min: 0, max: 1 },
    isFilled: { t: 'bool' }
}

const lineGroupPatch: Record<string, FieldValidator> = {
    name: { t: 'str', max: 100, nullable: true },
    lineType: { t: 'enum', values: [LineType.common, LineType.terrain] },
    staStylePriority: { t: 'num', int: true }
}

const textTagPatch: Record<string, FieldValidator> = {
    pos: { t: 'coord' },
    text: { t: 'str', max: 200, nullable: true },
    textS: { t: 'str', max: 200, nullable: true },
    pinyinConvertPreset: { t: 'str', max: 64, nullable: true },
    padding: { t: 'num', min: 0, max: 99 },
    width: { t: 'num', min: 0, max: 999 },
    anchorX: { t: 'num', min: -1, max: 1 },
    anchorY: { t: 'num', min: -1, max: 1 },
    dropCap: { t: 'bool' },
    dropCapLength: { t: 'num', min: 0, max: 9, int: true },
    icon: { t: 'num', min: 0, int: true },
    opacity: { t: 'num', min: 0, max: 1 },
    angle: { t: 'num', min: -Math.PI * 2, max: Math.PI * 2 },
    carpet: { t: 'bool' },
    carpetWidth: { t: 'num', min: 0, max: 20 },
    carpetOpacity: { t: 'num', min: 0, max: 1 }
}

export const TOOL_SAVE_OP_PATCH_WHITELIST: Record<ToolSaveOpTarget, Record<string, FieldValidator>> = {
    point: pointPatch,
    line: linePatch,
    lineGroup: lineGroupPatch,
    textTag: textTagPatch
}

function isCoord(v: unknown): v is Coord {
    return Array.isArray(v) && v.length === 2
        && typeof v[0] === 'number' && Number.isFinite(v[0])
        && typeof v[1] === 'number' && Number.isFinite(v[1])
}

function validateFieldValue(fv: FieldValidator, v: unknown): boolean {
    switch(fv.t){
        case 'coord':
            return isCoord(v)
        case 'num': {
            if(typeof v !== 'number' || !Number.isFinite(v))
                return false
            if(fv.int && !Number.isInteger(v))
                return false
            if(fv.min !== undefined && v < fv.min)
                return false
            if(fv.max !== undefined && v > fv.max)
                return false
            return true
        }
        case 'str':
            if(v === null)
                return fv.nullable === true
            return typeof v === 'string' && v.length <= fv.max
        case 'bool':
            return typeof v === 'boolean'
        case 'enum':
            return typeof v === 'number' && fv.values.includes(v)
    }
}

/**
 * 校验 saveOps（应用与 action 返回处理共用，单一校验口径）。
 * 严格模式：结构/目标/字段/值任一非法即返回错误串——调用方整体拒绝，不部分应用。
 */
export function validateToolSaveOps(raw: unknown): { ops: ToolSaveOp[], error?: string } {
    if(!Array.isArray(raw))
        return { ops: [], error: 'saveOps 必须是数组' }
    if(raw.length === 0)
        return { ops: [], error: 'saveOps 为空' }
    if(raw.length > TOOL_SAVE_OPS_LIMIT)
        return { ops: [], error: `saveOps 过多（${raw.length}），上限 ${TOOL_SAVE_OPS_LIMIT}` }
    const ops: ToolSaveOp[] = []
    for(const [i, item] of raw.entries()){
        const at = `saveOps[${i}]`
        if(!item || typeof item !== 'object' || Array.isArray(item))
            return { ops: [], error: `${at}：必须是对象` }
        const d = item as Record<string, unknown>
        if(d.op !== 'update')
            return { ops: [], error: `${at}：v1 仅支持 op:'update'` }
        const target = d.target
        if(target !== 'point' && target !== 'line' && target !== 'lineGroup' && target !== 'textTag')
            return { ops: [], error: `${at}：target 必须是 point|line|lineGroup|textTag` }
        if(typeof d.id !== 'number' || !Number.isInteger(d.id))
            return { ops: [], error: `${at}：id 必须是整数` }
        if(!d.patch || typeof d.patch !== 'object' || Array.isArray(d.patch))
            return { ops: [], error: `${at}：patch 必须是对象` }
        const whitelist = TOOL_SAVE_OP_PATCH_WHITELIST[target]
        const patch: Record<string, unknown> = {}
        for(const [k, v] of Object.entries(d.patch as Record<string, unknown>)){
            const fv = whitelist[k]
            if(!fv)
                return { ops: [], error: `${at}：${target} 不允许修改字段 "${k}"` }
            if(!validateFieldValue(fv, v))
                return { ops: [], error: `${at}：字段 "${k}" 的值非法` }
            patch[k] = v
        }
        if(Object.keys(patch).length === 0)
            return { ops: [], error: `${at}：patch 为空` }
        ops.push({ op: 'update', target, id: d.id, patch })
    }
    return { ops }
}

// ===== emitFile 校验（§5.2）=====

export const TOOL_FILE_COUNT_LIMIT = 32
export const TOOL_FILE_IMAGE_MAX = 256 * 1024
export const TOOL_FILE_TEXT_MAX = 64 * 1024
const TOOL_FILE_NAME_MAX = 128

/**
 * 校验 emitFile 载荷：name 合法（无路径分隔/穿越），image 须
 * `data:image/*;base64` 且 ≤256KB，text ≤64KB。返回错误串或 undefined。
 */
export function validateToolFilePayload(name: unknown, file: unknown): string | undefined {
    if(typeof name !== 'string' || name.length === 0 || name.length > TOOL_FILE_NAME_MAX)
        return `文件名必须是 1~${TOOL_FILE_NAME_MAX} 字符的字符串`
    if(name.includes('/') || name.includes('\\') || name.includes('..'))
        return '文件名不能包含路径分隔符'
    if(!file || typeof file !== 'object' || Array.isArray(file))
        return 'file 必须是对象'
    const f = file as ToolFilePayload
    if(f.type === 'image'){
        if(typeof f.dataUrl !== 'string'
            || !/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(f.dataUrl))
            return '图片文件必须提供 data:image/*;base64 的 dataUrl'
        if(f.dataUrl.length > TOOL_FILE_IMAGE_MAX)
            return `图片 dataUrl 超过 ${TOOL_FILE_IMAGE_MAX / 1024}KB 上限`
        return undefined
    }
    if(f.type === 'text'){
        if(typeof f.content !== 'string')
            return '文本文件必须提供字符串 content'
        if(f.content.length > TOOL_FILE_TEXT_MAX)
            return `文本内容超过 ${TOOL_FILE_TEXT_MAX / 1024}KB 上限`
        return undefined
    }
    return "file.type 必须是 'image'|'text'"
}

/**
 * §12 校验 toolHost.select 载荷（结构/上限；id 引用存在性在宿主应用侧
 * applyViewOps 预检——任一缺失整体拒绝并 throw，与 saveOps 原子性同哲学）。
 */
export function validateToolSelectPayload(raw: unknown): string | undefined {
    if(!raw || typeof raw !== 'object' || Array.isArray(raw))
        return 'select 载荷必须是对象'
    const p = raw as Record<string, unknown>
    const isId = (v: unknown) => typeof v === 'number' && Number.isInteger(v)
    for(const k of ['activePtId', 'activeLineId', 'activeTextTagId'] as const){
        if(p[k] !== undefined && !isId(p[k]))
            return `${k} 必须是整数 id`
    }
    const idArr = (v: unknown, k: string): number[] | string => {
        if(v === undefined)
            return []
        if(!Array.isArray(v))
            return `${k} 必须是 id 数组`
        for(const id of v)
            if(!isId(id))
                return `${k} 只能包含整数 id`
        return v as number[]
    }
    const ptIds = idArr(p.ptIds, 'ptIds')
    if(typeof ptIds === 'string')
        return ptIds
    const tagIds = idArr(p.textTagIds, 'textTagIds')
    if(typeof tagIds === 'string')
        return tagIds
    if(ptIds.length + tagIds.length > TOOL_SELECT_MAX)
        return `多选集合共 ${ptIds.length + tagIds.length} 条，超过上限 ${TOOL_SELECT_MAX}`
    if(p.mode !== undefined && p.mode !== 'replace' && p.mode !== 'add')
        return "mode 必须是 'replace'|'add'"
    return undefined
}

/** §12 校验 toolHost.focusView 载荷：pos/ptId/lineId 三选一 */
export function validateToolFocusViewPayload(raw: unknown): string | undefined {
    if(!raw || typeof raw !== 'object' || Array.isArray(raw))
        return 'focusView 载荷必须是对象'
    const p = raw as Record<string, unknown>
    const hasPos = p.pos !== undefined
    const hasPt = p.ptId !== undefined
    const hasLine = p.lineId !== undefined
    if(Number(hasPos) + Number(hasPt) + Number(hasLine) !== 1)
        return 'pos / ptId / lineId 必须三选一'
    if(hasPos){
        if(!Array.isArray(p.pos) || p.pos.length !== 2
            || !p.pos.every(v => typeof v === 'number' && Number.isFinite(v)))
            return 'pos 必须是二元有限数坐标'
        return undefined
    }
    const id = hasPt ? p.ptId : p.lineId
    if(typeof id !== 'number' || !Number.isInteger(id))
        return `${hasPt ? 'ptId' : 'lineId'} 必须是整数 id`
    return undefined
}
