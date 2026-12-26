// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useEnvStore } from "aarc-core/models/stores/envStore";
import { useCvs, useCvsBlocksControlStore } from "../common/cvs";
import { useGridCvsWorker } from "../workers/gridCvsWorker";
import { defineStore, storeToRefs } from "pinia";
import { useSnapStore } from "aarc-core/models/stores/snapStore";
import { useEditorLocalConfigStore } from "aarc-core/app/localConfig/editorLocalConfig";
import { watch } from "vue";

export const useBaseCvsDispatcher = defineStore('baseCvsDispatcher', ()=>{
    const canvasIdPrefix = 'base'
    const { getCtx } = useCvs(canvasIdPrefix)
    const { rescaled } = useEnvStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    rescaled.push(renderBaseCvs)
    cvsBlocksControlStore.blocksReformHandler.push(renderBaseCvs)
    const { renderGrid } = useGridCvsWorker()
    const { snapGridEnabled } = storeToRefs(useSnapStore())
    const { gridLabelSize } = storeToRefs(useEditorLocalConfigStore())
    function renderBaseCvs(){
        if(!snapGridEnabled.value)
            return
        const ctx = getCtx()
        renderGrid(ctx)
    }
    watch(snapGridEnabled, ()=>{
        if(snapGridEnabled.value)
            renderBaseCvs()
        else
            getCtx()//默认就会清屏
    })
    watch(gridLabelSize, ()=>{
        if(snapGridEnabled.value)
            renderBaseCvs()
    })
    return { renderBaseCvs, canvasIdPrefix }
})