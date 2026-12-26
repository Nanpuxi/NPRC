// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save, TextTag } from "aarc-core/models/save";
import { introHead } from "aarc-core/models/stores/textTagEditStore";

export function initFreshNewTextTags(s:Save, getNewId:()=>number){
    const text = 
        `${introHead}\n` +
        "点击左侧的“线路”按钮，创建第一条线路\n" + 
        "点击线路的车站，拖动延长手柄，延长线路\n" + 
        "要移动任何东西，先点击选中，再拖动它\n" +
        "点击车站后，在顶部的输入框中输入站名（站名也可以拖）\n" +
        "点击左侧“画布”按钮，可调整画布尺寸\n" +
        "点击本标签，然后拖拽到屏幕左上角删除"
    const initialTTs:TextTag[] = [{
        id:getNewId(),
        pos: [500, 10],
        text,
        textS: "如果不清楚怎么控制线路，请查看首页顶部的使用说明",
        textOp: {color: '#000000', size: 0.8},
        textSOp: {color:'#999999', size: 1.2},
        anchorY: 1,
        anchorX: 0,
        textAlign: 1
    }]
    s.textTags ??= []
    s.textTags.push(...initialTTs)
    console.log('[初始化]文本标签（新手引导用）')
}