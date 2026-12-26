// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 自动生成车站编号（ControlPoint.staNumberPerLine）的纯计算部分。
 * 编号规则：基准点取"起始值"，正数方向逐站递增（起始值+步数）；反方向逐站
 * 编为 -1、-2…（与起始值无关）——例：ABCD 四点、基准 B、正数方向朝 C、
 * 起始值 1、补0时：A=-01、B=01、C=02。"单数字补0"对个位数补前导0
 * （负号取绝对值后补，如 -1 → "-01"）。
 */

/** 线路内参与编号的点 id 顺序：环线闭合点（末尾与开头同 id）仅开头出现一次 */
export function staNumberOrderPtIds(pts: number[]): number[] {
    if (pts.length > 2 && pts[0] === pts[pts.length - 1])
        return pts.slice(0, -1)
    return [...pts]
}

/** 由有向步数算出编号字符串：非负侧 = 起始值 + 步数，负侧 = 步数（负数本身） */
export function formatStaNumber(offset: number, start: number, pad: boolean): string {
    const n = offset >= 0 ? start + offset : offset
    const sign = n < 0 ? '-' : ''
    let digits = String(Math.abs(n))
    if (pad && digits.length === 1)
        digits = '0' + digits
    return sign + digits
}

/** 参与编号的一点：ptId + 在当前线路下是否"自动生成时跳过本站"（跳过的站不分配编号，也不占序号） */
export interface StaNumberAssignPt {
    ptId: number
    skip: boolean
}

/**
 * 生成全部编号分配：基准点取起始值（自身被跳过时锚定序号但不分配），正数方向
 * 逐站递增、反方向逐站编为 -1、-2…；跳过的站不占序号（其后各站序号前移）。
 */
export function assignStaNumbers(
    pts: StaNumberAssignPt[],
    baseIdx: number,
    dir: 'prev' | 'next',
    start: number,
    pad: boolean
): { ptId: number, num: string }[] {
    const res: { ptId: number, num: string }[] = []
    if (baseIdx < 0 || baseIdx >= pts.length)
        return res
    if (!pts[baseIdx].skip)
        res.push({ ptId: pts[baseIdx].ptId, num: formatStaNumber(0, start, pad) })
    const walk = (stepDir: 1 | -1, positive: boolean) => {
        let k = 0
        for (let idx = baseIdx + stepDir; idx >= 0 && idx < pts.length; idx += stepDir) {
            if (pts[idx].skip)
                continue
            k++
            res.push({ ptId: pts[idx].ptId, num: formatStaNumber(positive ? k : -k, start, pad) })
        }
    }
    walk(dir === 'next' ? 1 : -1, true)
    walk(dir === 'next' ? -1 : 1, false)
    return res
}
