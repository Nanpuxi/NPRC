// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Line, LineGroup, TextTag } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { StyleParamValues } from "../recordCanvas/params"
import { defaultLineGroupOf } from "../staStyle/defaultGroup"

/**
 * 标签样式级联的归属判定与参数分层预合并（2026-12-09 自 cascade.ts 抽出，
 * 对标 staStyle/owner.ts 的抽法）：collect.ts 的参数预合并也引用本模块，
 * 放在 cascade 会与 sandboxHost→collect 形成循环依赖。
 */

/**
 * forId 的级联归属解析：forId → 线路（支线换成族主线，链与组都按主线走）→
 * 线路组（line.group；未指派组 → 默认分组 duck 包装；悬空 group 不贡献）
 */
export function resolveTagCascadeOwners(t: TextTag): { line: Line | undefined, group: LineGroup | undefined } {
    if(t.forId === undefined)
        return { line: undefined, group: undefined }
    const saveStore = useSaveStore()
    let line = saveStore.getLineById(t.forId)
    if(!line)
        return { line: undefined, group: undefined }
    if(line.parent !== undefined)
        line = saveStore.getLineById(line.parent) ?? line
    let group: LineGroup | undefined
    if(line.group !== undefined)
        group = saveStore.save?.lineGroups?.find(g => g.id === line.group)
    else
        group = defaultLineGroupOf(useConfigStore().config.lineGroupDefault)
    return { line, group }
}

/**
 * 参数分层预合并（2026-11-29，仿 staStyle/owner.ts 的 mergeLeveledStaStyleParams）：
 * 把"标签覆盖 ?? 归属线路 ?? 归属线路组"按键预合并成一张单元值表——决议变为
 * (标签 ?? 线 ?? 组) ?? 全局 ?? 声明默认。链与参数是正交字段：不设链的
 * 线路/组，设了参数同样生效（候选 = 归属本身，无 staStyle 的优先级竞争）。
 *
 * 消费方：collect.collectTagInfo 将其写入 info.styleParams（2026-12-09 修复——
 * 此前仅 recCache 外层签名使用合并值，沙箱样式内部签名与发给脚本的 params
 * 只取标签级原始覆盖，线/组级参数对沙箱脚本不可达），外层签名
 * （recCache resolveTagChainParams）与沙箱内部（SandboxedTagStyle.effectiveParams）
 * 由此共用同一份合并值，口径一致。
 *
 * 刻意不做 memo（与 staStyle 侧的引用 memo 不同）：标签参数编辑
 * （TextTagOptions/线/组级参数弹窗）存在原地改值写入，逐帧现算保证当帧
 * 可见——标签数量级小，合并只是 1-3 张小对象展开，无性能顾虑
 */
export function mergeLeveledTagStyleParams(t: TextTag): StyleParamValues | undefined {
    const { line, group } = resolveTagCascadeOwners(t)
    const lineP = line?.tagStyleParams
    const groupP = group?.tagStyleParams
    if(!lineP && !groupP)
        return t.tagStyleParams
    return { ...groupP, ...lineP, ...t.tagStyleParams }
}
