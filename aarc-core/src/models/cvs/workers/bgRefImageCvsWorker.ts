// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useConfigStore } from "aarc-core/models/stores/configStore";
import { defineStore, storeToRefs } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { useBgRefImageStore } from "aarc-core/models/stores/saveDerived/bgRefImgStore";
import { calcBgImageLayout } from "aarc-core/utils/layout/calcBgImageLayout";

export const useBgRefImageCvsWorker = defineStore('bgRefImageCvsWorker', () => {
    const cs = useConfigStore()
    const bgRefImageStore = useBgRefImageStore()
    const { cvsWidth, cvsHeight } = storeToRefs(useSaveStore())

    function renderBgRefImage(ctx: CvsContext) {
        const cfg = cs.config.bgRefImage
        const img = document.getElementById(bgRefImageStore.bgRefImageElementId)
        // 如果未设置"用于导出"，则不绘制背景图（否则未代理，是tainted）
        if (!cfg.export || !img || !(img instanceof HTMLImageElement))
            return
        const layout = calcBgImageLayout(
            cfg,
            cvsWidth.value,
            cvsHeight.value,
            img.naturalWidth,
            img.naturalHeight
        )
        if (!layout)
            return
        const { left, top, width, height, opacity } = layout
        let oriAlpha = ctx.globalAlpha
        ctx.globalAlpha = opacity
        ctx.drawImage(img, left, top, width, height)
        ctx.globalAlpha = oriAlpha
    }

    return {
        renderBgRefImage
    }
})
