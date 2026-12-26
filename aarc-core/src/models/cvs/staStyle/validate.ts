// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { REC_IMAGE_DATAURL_MAX, REC_INSTRUCTION_COUNT_LIMIT, validateRecInstructions } from "../recordCanvas/validate"
import { PaletteColorKey } from "./types"

/**
 * 沙箱录制结果校验器（docs/diy-sta-style/sandbox.md 5.5）：沙箱返回值不可信。
 * 指令骨架（操作名白名单/参数有限性/条数上限/渐变与 pattern 引用次序）由
 * recordCanvas/validate.ts 的领域无关校验器承担（2026-10-28 下沉），本文件保留
 * 车站领域特定的 ColorRef 校验（palette key/clusterRule/side/atPt 名单）与
 * StaMeta 校验。返回错误原因字符串；合法返回 undefined。
 */

/** 单个录制单元（一个点/一个团的一个槽）的指令条数上限 */
export const STA_INSTRUCTION_COUNT_LIMIT = REC_INSTRUCTION_COUNT_LIMIT

/** drawImage data URL 长度上限（校验器拒绝超长，防止录制/传输被图片撑爆） */
export const STA_IMAGE_DATAURL_MAX = REC_IMAGE_DATAURL_MAX

const paletteKeys: PaletteColorKey[] = ['bg', 'mark', 'markActive', 'staFill', 'exchange', 'linkMark']
const clusterRules = ['all', 'any', 'none']
const lineColorSides = ['prev', 'next']

/** 车站领域的 ColorRef 校验（recordCanvas 校验器的 validatePaintRef 钩子） */
function validateStaPaintRef(r: Record<string, unknown>): string | undefined {
    const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    if(r.clusterRule !== undefined && !clusterRules.includes(r.clusterRule as string))
        return `非法 clusterRule: ${String(r.clusterRule)}`
    if(r.side !== undefined && !lineColorSides.includes(r.side as string))
        return `非法 side: ${String(r.side)}`
    if(r.$colorRef === 'line'){
        if(!isFiniteNum(r.lineId))
            return 'line ref 的 lineId 必须是有限数值'
        if(r.atPt !== undefined && !isFiniteNum(r.atPt))
            return 'line ref 的 atPt 必须是有限数值'
        return undefined
    }
    if(r.$colorRef === 'palette'){
        if(r.atPt !== undefined)
            return 'palette ref 不支持 atPt'
        if(r.side !== undefined)
            return 'palette ref 不支持 side'
        if(!paletteKeys.includes(r.key as PaletteColorKey))
            return `非法 palette key: ${String(r.key)}`
        return undefined
    }
    return `未知颜色引用: ${String(r.$colorRef)}`
}

export function validateStaInstructions(intrs: unknown): string | undefined {
    return validateRecInstructions(intrs, { validatePaintRef: validateStaPaintRef })
}

/** StaMeta 合法字段（docs 4.1 StaMeta：命中半径/剔除外扩/站名参考尺寸/不渲染站名/不渲染引导线） */
const staMetaKeys = ['hitRadius', 'omitPadding', 'nameSize', 'noStaName', 'noLeader']

/**
 * 沙箱 meta 返回值校验（docs 5.6）：meta 随录制同批 invoke 取值，
 * 结构非法/数值非有限时由宿主回退空 meta（非致命，不触发 errored 降级）。
 * noStaName/noLeader 为布尔字段（要求宿主不渲染站名/引导线），其余为有限数值。
 * 返回错误原因字符串；合法返回 undefined。
 */
export function validateStaMeta(v: unknown): string | undefined {
    if(!v || typeof v !== 'object' || Array.isArray(v))
        return 'meta 必须是对象'
    for(const [k, val] of Object.entries(v)){
        if(!staMetaKeys.includes(k))
            return `非法 meta 字段: ${k}`
        if(k === 'noStaName' || k === 'noLeader'){
            if(typeof val !== 'boolean')
                return `meta.${k} 必须是布尔值`
            continue
        }
        if(!(typeof val === 'number' && Number.isFinite(val)))
            return `meta.${k} 必须是有限数值`
    }
    return undefined
}
