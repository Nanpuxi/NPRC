// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 由线路名生成线路简称（Line.nameShort）：取名称开头的 A-Za-z0-9 部分（至多3字符），
 * 开头一个字母/数字都没有时，只取名称的第一个字符。
 * padSingleDigit 为 true 时，若结果是单个数字则前面补一个0（如"2"→"02"）。
 * 生成的简称仅供自定义车站样式使用（docs/diy-sta-style/README.md 第 3 节）。
 */
export function genLineNameShort(name: string, padSingleDigit = false): string {
    const m = /^[A-Za-z0-9]{1,3}/.exec(name)
    let sn = m ? m[0] : name.slice(0, 1)
    if(padSingleDigit && /^[0-9]$/.test(sn))
        sn = '0' + sn
    return sn
}
