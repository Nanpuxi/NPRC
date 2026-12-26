// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { LineStyle, Save } from "aarc-core/models/save";

export const freshNewLineStylesVersion = 1
export function initFreshNewLineStyles(s:Save, getNewId:()=>number){
    s.lineStyles ??= []
    s.lineStyles.push(
        {
            id: getNewId(),
            name: '快线',
            layers:[
                {color:'#FFFFFF', width:0.15, opacity:1}
            ]
        },
        {
            id: getNewId(),
            name: '铁路',
            layers:[
                {color:'#FFFFFF', width:0.6, opacity:1, dash:'4 4'}
            ]
        })
    console.log('[初始化]线路样式')
}

export function upgradeLineStyle(ls:LineStyle){
    for(const layer of ls.layers){
        if('dashCap' in layer){
            layer.cap = layer.dashCap as any
            delete (layer as any).dashCap
        }
    }
}

export function upgradeLineStyles(s:Save, _getNewId:()=>number){
    const ver = s.meta.lineStylesVersion ?? 0
    if(ver < 1){
        s.lineStyles ??= []
        for(const ls of s.lineStyles){
            upgradeLineStyle(ls)
        }
        s.meta.lineStylesVersion = 1
        console.log('[升级]线路样式:1')
    }
}