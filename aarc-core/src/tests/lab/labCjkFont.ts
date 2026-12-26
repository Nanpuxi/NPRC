// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import * as fs from 'node:fs'

/**
 * lab（staStyle/tagStyle 样式沙箱）共享的 CJK 字体注册：
 * 样式脚本在 node 端自建 OffscreenCanvas 做 measureText 布局，lab 用
 * @napi-rs/canvas 垫 shim 并在此注册 CJK 字体；车站/标签两个 lab 的
 * driver shim 与 PNG 渲染共用本函数，保证"脚本测量布局"与"实际绘制"
 * 字体一致（候选只维护一份，避免两处漂移）。
 * Windows 上 napi-rs 不做 CJK 字体回退，须把候选字体以 sans-serif 别名
 * 注册，使脚本内 '…px sans-serif' 的 measureText 用同一套字体度量。
 * 找不到就用系统默认，不阻断；返回是否注册成功。
 */
export async function registerLabCjkFont(): Promise<boolean> {
    try {
        const { GlobalFonts } = await import('@napi-rs/canvas')
        const candidates: [path: string, nameHint?: string][] = [
            ['C:/Windows/Fonts/msyh.ttc', 'sans-serif'],
            ['C:/Windows/Fonts/simhei.ttf', 'sans-serif'],
            ['C:/Windows/Fonts/simsun.ttc', 'sans-serif'],
            ['/System/Library/Fonts/PingFang.ttc'],
            ['/System/Library/Fonts/STHeiti Light.ttc'],
            ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'],
            ['/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc']
        ]
        for (const [p, hint] of candidates) {
            try {
                if (fs.existsSync(p) && GlobalFonts.registerFromPath(p, hint))
                    return true
            } catch { /* 尝试下一个 */ }
        }
    } catch { /* 无字体管理器也能画非文字部分 */ }
    return false
}
