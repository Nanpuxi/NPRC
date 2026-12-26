// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { useFormalizedLineStore } from '../saveDerived/formalizedLineStore'
import { useStaNameMainRectStore, useStaNameRectStore } from "../saveDerived/staNameRectStore";
import { useTextTagRectStore } from "../saveDerived/textTagRectStore";
import { useLineExtendStore } from "../saveDerived/saveDerivedDerived/lineExtendStore";
import { useCvsBlocksControlStore } from "aarc-core/models/cvs/common/cvs";
import { useStaClusterStore } from "../saveDerived/staClusterStore";
import { useEnvStore } from "../envStore";
import { usePointLinkStore } from "../pointLinkStore";
import { useIconStore } from "../iconStore";
import { useStaStyleStore } from "../staStyleStore";
import { useTagStyleStore } from "../tagStyleStore";
import { useCustomToolStore } from "../customToolStore";
import { useDiscardAreaStore } from "../discardAreaStore";
import { useNameEditStore } from "../nameEditStore";
import { useTextTagEditStore } from "../textTagEditStore";
import { useNamePosMemoryStore } from "./namePosMemoryStore";
import { SavePatch, saveDiffToSavePatch } from "../saveDerived/staClusterStore.pure";
import { SaveDiff } from "aarc-core/models/save/saveDiff";
import { clearStaCascadeMemo } from "aarc-core/models/cvs/staStyle/cascadeRuntime";
import { clearTagCascadeMemo } from "aarc-core/models/cvs/tagStyle/cascade";
import { bumpToolDataEpoch } from "aarc-core/models/customTool/epoch";

/**
 * 在加载前重置所有状态（已废弃）  
 * 依然有“串台”的情况发生，无法定位原因  
 * 所以改为刷新页面(location.reload)确保状态全新  
 * 见models\stores\utils\loadedSave.ts
 */
export const useResetterStore = defineStore('resetter', ()=>{
    const needClearItemsStoreUses:(()=>{clearItems:()=>void})[] = [
        useFormalizedLineStore,
        useStaNameRectStore,
        useStaNameMainRectStore,
        useTextTagRectStore,
        useLineExtendStore,
        useCvsBlocksControlStore,
        usePointLinkStore,
        useIconStore,
        useDiscardAreaStore,
        useNameEditStore,
        useTextTagEditStore,
        useNamePosMemoryStore
    ]

    // 远程 op 的纯数据刷新只失效“由存档数据派生的缓存”；
    // 不触碰本地编辑/交互态（nameEdit/textTagEdit 的编辑中状态、pointLink 的连线创建、
    // discardArea 的拖删状态、namePosMemory 的站名位置记忆、envStore 的激活对象），
    // 避免远程变更打断本地正在进行的输入或拖动。
    // 注意不含 cvsBlocksControl：画布块几何只取决于视口框/分辨率比，不由存档数据派生，
    // 而其 clearItems 会清空 blocksControl（canvas DOM 随之销毁）——每条远程 op 都重建
    // 画布块是远程重渲染白闪的根源
    const remoteDataCacheStoreUses:(()=>{clearItems:()=>void})[] = [
        useFormalizedLineStore,
        useStaNameRectStore,
        useStaNameMainRectStore,
        useTextTagRectStore,
        useLineExtendStore,
        useIconStore
    ]

    /**
     * @param patch undo/redo 应用的补丁；staClusterStore 会据此决定保留缓存、
     * 增量恢复还是全量重建。不传（如加载/stash 路径）时保守地全部清空
     */
    function resetDerivedStores(patch?: SavePatch){
        for(const use of needClearItemsStoreUses){
            use().clearItems()
        }
        useStaClusterStore().restoreWithPatch(patch)
        clearStaCascadeMemo()
        clearTagCascadeMemo()
        const envStore = useEnvStore()
        envStore.endEveryEditing()
        envStore.cancelActive()
        envStore.closeOps()
    }

    /**
     * 协作场景：远程 op 应用到存档后的派生态刷新。
     * 与 resetDerivedStores 的区别：不结束编辑、不取消激活对象、不清理交互态
     * @param diff 本次应用的协作 diff；staClusterStore 据此决定保留/增量/重建。
     * 不传时保守地全量重建 cluster
     */
    function refreshDerivedStoresForRemote(diff?: SaveDiff){
        for(const use of remoteDataCacheStoreUses){
            use().clearItems()
        }
        useStaClusterStore().restoreWithPatch(diff ? saveDiffToSavePatch(diff) : undefined)
        clearStaCascadeMemo()
        clearTagCascadeMemo()
    }

    /**
     * 重启派生 store（await 图标加载完成；车站样式经代码快照比对增量重载）。
     * @param repairCanvasBlocks 是否重刷画布块。undo/stash 等整档重置会先 clearItems 掉
     * 画布块（canvas DOM 随之销毁），须在此重建并借 reform handler 补绘；
     * 远程 op 只失效数据缓存、不碰画布块，传 false——否则每条 op 都因重建 canvas DOM
     * 产生空白帧（白闪），还可能与同步渲染竞争把内容画到已离屏的旧 canvas 上
     */
    async function relaunchDerivedStores(repairCanvasBlocks = true){
        //数据代际：undo/redo/stash.thaw 等整档替换经本函数重建派生数据，其后的
        //补绘渲染走 blocksReformHandler 的 suppress 路径（不再由渲染侧 bump epoch，
        //否则录制到达触发的 suppress 重绘会每帧失效工具缓存形成活锁）——
        //数据口径已整体变化，此处必须显式推进代际，否则工具快照缓存陈旧
        bumpToolDataEpoch()
        await useIconStore().ensureAllLoaded()
        await useStaStyleStore().ensureAllLoaded()
        await useTagStyleStore().ensureAllLoaded()
        await useCustomToolStore().ensureAllLoaded()
        if(repairCanvasBlocks)
            useCvsBlocksControlStore().refreshBlocks()
    }

    return { resetDerivedStores, refreshDerivedStoresForRemote, relaunchDerivedStores }
})