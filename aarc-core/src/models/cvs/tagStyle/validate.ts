// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { REC_IMAGE_DATAURL_MAX, REC_INSTRUCTION_COUNT_LIMIT, validateRecInstructions } from "../recordCanvas/validate"
import { TagPaletteColorKey } from "./types"

/**
 * 沙箱录制结果校验器（docs/diy-tag-style/README.md §3.3，对标
 * docs/diy-sta-style/sandbox.md 5.5）：沙箱返回值不可信。
 * 指令骨架（操作名白名单/参数有限性/条数上限/渐变与 pattern 引用次序）由
 * recordCanvas/validate.ts 的领域无关校验器承担，本文件保留文字标签领域特定的
 * ColorRef 校验（line/lineText/palette 名单）与 TagMeta 校验。
 * 返回错误原因字符串；合法返回 undefined。
 */

/** 单个录制单元（一条标签）的指令条数上限 */
export const TAG_INSTRUCTION_COUNT_LIMIT = REC_INSTRUCTION_COUNT_LIMIT

/** drawImage data URL 长度上限（校验器拒绝超长，防止录制/传输被图片撑爆） */
export const TAG_IMAGE_DATAURL_MAX = REC_IMAGE_DATAURL_MAX

const paletteColorKeys: TagPaletteColorKey[] = ['bgColor', 'textTagFontColorHex', 'textTagSubFontColorHex']

/** 文字标签领域的 ColorRef 校验（recordCanvas 校验器的 validatePaintRef 钩子） */
function validateTagPaintRef(r: Record<string, unknown>): string | undefined {
    if(r.$colorRef === 'line' || r.$colorRef === 'lineText'){
        if(!(typeof r.lineId === 'number' && Number.isFinite(r.lineId)))
            return `${r.$colorRef} ref 的 lineId 必须是有限数值`
        return undefined
    }
    if(r.$colorRef === 'palette'){
        if(!paletteColorKeys.includes(r.key as TagPaletteColorKey))
            return `非法 palette key: ${String(r.key)}`
        return undefined
    }
    return `未知颜色引用: ${String(r.$colorRef)}`
}

export function validateTagInstructions(intrs: unknown): string | undefined {
    return validateRecInstructions(intrs, { validatePaintRef: validateTagPaintRef })
}

/** hitRect 尺寸上限（防止恶意/错误 meta 撑出荒谬命中区） */
export const TAG_HITRECT_MAX = 100000

/**
 * 沙箱 meta 返回值校验（对标 validateStaMeta）：meta 随录制同批 invoke 取值，
 * 结构非法/数值非有限时由宿主回退空 meta（非致命，不触发 errored 降级）。
 * 合法字段：hitRect（{dx,dy,w,h} 有限数值，w/h ∈ [0, TAG_HITRECT_MAX]）与
 * hitQuad（恰好 4 个 [x,y] 有限数值点，偏移绝对值 ≤ TAG_HITRECT_MAX，
 * 2026-12-08）。返回错误原因字符串；合法返回 undefined。
 */
export function validateTagMeta(v: unknown): string | undefined {
    if(!v || typeof v !== 'object' || Array.isArray(v))
        return 'meta 必须是对象'
    for(const [k, val] of Object.entries(v)){
        if(k === 'hitRect'){
            if(!val || typeof val !== 'object' || Array.isArray(val))
                return 'meta.hitRect 必须是对象'
            const hr = val as Record<string, unknown>
            for(const f of ['dx', 'dy', 'w', 'h']){
                const n = hr[f]
                if(!(typeof n === 'number' && Number.isFinite(n)))
                    return `meta.hitRect.${f} 必须是有限数值`
            }
            if((hr.w as number) < 0 || (hr.w as number) > TAG_HITRECT_MAX
                || (hr.h as number) < 0 || (hr.h as number) > TAG_HITRECT_MAX)
                return `meta.hitRect 宽高必须在 [0, ${TAG_HITRECT_MAX}] 区间`
            continue
        }
        if(k === 'hitQuad'){
            if(!Array.isArray(val) || val.length !== 4)
                return 'meta.hitQuad 必须是恰好 4 个点的数组'
            for(let i = 0; i < 4; i++){
                const p = val[i]
                if(!Array.isArray(p) || p.length !== 2
                    || !(typeof p[0] === 'number' && Number.isFinite(p[0]))
                    || !(typeof p[1] === 'number' && Number.isFinite(p[1])))
                    return `meta.hitQuad[${i}] 必须是 [x, y] 有限数值对`
                if(Math.abs(p[0]) > TAG_HITRECT_MAX || Math.abs(p[1]) > TAG_HITRECT_MAX)
                    return `meta.hitQuad[${i}] 偏移绝对值须在 ${TAG_HITRECT_MAX} 以内`
            }
            continue
        }
        return `非法 meta 字段: ${k}`
    }
    return undefined
}
