// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import Color from "color";
import { ColorProcBase } from "./colorProc";

export class ColorProcDownplay extends ColorProcBase{
    protected convertColor(inputColor: string): string {
        let c = new Color(inputColor)
        let [h, _, l] = c.hsl().array()
        let newL = l * 0.4 + 60 // 0～100 映射到 60～90
        c = Color.hsl(h, 0, newL)
        return c.hex()
    }
}