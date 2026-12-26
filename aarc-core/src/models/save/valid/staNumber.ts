// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save } from "../../save"

export function healStaNumberPerLine(obj: Pick<Save, 'points' | 'lines'>, lineId?: number) {
    const lineIds = lineId === undefined ? new Set(obj.lines.map(l => l.id)) : undefined
    for (const pt of obj.points) {
        if (!pt || typeof pt !== 'object')
            continue
        healRec(pt.staNumberPerLine, v => typeof v === 'string', v => { pt.staNumberPerLine = v })
        healRec(pt.staNumberSkipPerLine, v => v === true, v => { pt.staNumberSkipPerLine = v })
    }
    function healRec<T>(rec: Record<number, T> | undefined, valid: (v: unknown) => v is T, write: (v: undefined) => void) {
        if (!rec)
            return
        for (const key of Object.keys(rec)) {
            const id = Number(key)
            if (lineId !== undefined ? id === lineId : !lineIds!.has(id))
                delete rec[id]
            else if (!valid(rec[id]))
                delete rec[id]
        }
        if (Object.keys(rec).length === 0)
            write(undefined)
    }
}
