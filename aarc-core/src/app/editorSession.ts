// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { DataSource, Save } from "aarc-core/models/save";
import { normalizeSave } from "aarc-core/models/save/saveNormalize";
import { autoUpdateDataSources, DataSourceMergeReport } from "aarc-core/models/save/dataSourceOps";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { useIconStore } from "aarc-core/models/stores/iconStore";
import { useStaStyleStore } from "aarc-core/models/stores/staStyleStore";
import { useTagStyleStore } from "aarc-core/models/stores/tagStyleStore";
import { useCustomToolStore } from "aarc-core/models/stores/customToolStore";
import { bumpToolDataEpoch } from "aarc-core/models/customTool/epoch";
import { useResourceAccessStore } from "aarc-core/models/stores/utils/resourceAccessStore";
import { useResetterStore } from "aarc-core/models/stores/utils/resetterStore";
import { useUndoStore } from "aarc-core/models/stores/utils/undoStore";
import { useMainCvsDispatcher } from "aarc-core/models/cvs/dispatchers/mainCvsDispatcher";
import { useRemoteRenderScheduler } from "aarc-core/models/collab/remoteRenderScheduler";
import { initAfterRemoteSaveApplied } from "aarc-core/models/collab/remoteOpApplier";
import { bumpSaveDataRevision } from "aarc-core/models/collab/saveDataRevision";
import { coordRound } from "aarc-core/utils/coordUtils/coordRound";
import { useCvsBlocksControlStore } from "aarc-core/models/cvs/common/cvs";
import { nextTick } from "vue";

/**
 * 编辑器会话入口（decoupling-step17.md 工作包 C）。
 * 把“存档数据进/出 core”的内部时序收口在此，
 * 宿主（web 的 Editor.vue / 未来 tauri）只传数据与选项，
 * 不再直接操作 core store 的装配顺序。
 */

export interface DataSourceUpdateEvents {
    onLoad?: (ds: DataSource) => void
    onDone?: (ds: DataSource, report: DataSourceMergeReport) => void
    onError?: (ds: DataSource, errmsg: string) => void
}

export interface LoadSaveOptions {
    /** 浏览模式（不渲染水印等）；由宿主据 preflight/所有权判定 */
    visitorMode: boolean
    /** "文本标签图标"栏目屏蔽文案；传入即屏蔽，文案会原样显示给用户 */
    iconAccessNotice?: string
    /** "数据源"栏目屏蔽文案 */
    dataSourcesAccessNotice?: string
    /** "线路样式"导入/导出侧栏"上传资源"页的屏蔽文案 */
    uploadAccessNotice?: string
    /** 数据源自动更新过程的事件回调（宿主日志等） */
    onDataSourceEvent?: DataSourceUpdateEvents
}

/**
 * 把存档数据装入编辑器：
 * normalize → 写入 store → 重建派生态 → 数据源自动更新 → 图标加载 → 车站样式加载 → undo 基线。
 * 正常返回后宿主即可挂载 Cvs/Menu；抛错说明存档数据损坏。
 */
export async function loadSaveIntoEditor(raw: unknown, opts: LoadSaveOptions): Promise<void> {
    const saveStore = useSaveStore()
    const resetterStore = useResetterStore()
    const iconStore = useIconStore()
    const resourceAccessStore = useResourceAccessStore()
    const undoStore = useUndoStore()
    const mainCvsDispatcher = useMainCvsDispatcher()

    mainCvsDispatcher.visitorMode = opts.visitorMode
    // 每次装载都赋值，切回可编辑存档时才不会残留上一次的屏蔽
    resourceAccessStore.iconAccessNotice = opts.iconAccessNotice
    resourceAccessStore.dataSourcesAccessNotice = opts.dataSourcesAccessNotice
    resourceAccessStore.uploadAccessNotice = opts.uploadAccessNotice
    saveStore.save = normalizeSave(raw)
    bumpToolDataEpoch()  // 整档替换：数据代际递增（首次渲染前的 action 取值即刻新鲜）
    // resetDerivedStores 不是废弃逻辑：此处语义是“新数据填充后重建派生态”，必须保留
    resetterStore.resetDerivedStores()
    saveStore.ensureLinesOrdered()
    if (saveStore.save) {
        await autoUpdateDataSources(saveStore.save, saveStore.getNewId, opts.onDataSourceEvent)
        await iconStore.ensureAllLoaded()
        await useStaStyleStore().ensureAllLoaded()
        await useTagStyleStore().ensureAllLoaded()
        await useCustomToolStore().ensureAllLoaded()
        // undo 基线：首次 push 即 initUndo，clear 后必须紧跟 push 重建基线
        undoStore.clear()
        undoStore.push(saveStore.save)
    }
}

/** 卸载编辑器会话：注销“主画布渲染完成”回调、销毁沙箱样式会话等 core 侧清理 */
export function disposeEditor(): void {
    useMainCvsDispatcher().initAfterMainCvsRendered(undefined)
    initAfterRemoteSaveApplied(undefined)
    useStaStyleStore().disposeAll()
    useTagStyleStore().disposeAll()
    useCustomToolStore().disposeAll()
    bumpToolDataEpoch()  // 会话销毁：数据代际推进，避免残留快照被复用
}

/**
 * 协作快照整档装填（collabSession 新客初始化 / Gap 重建用）：
 * 以房主快照为底替换当前存档——normalize → 重建派生态 → undo 基线重建。
 * 与 loadSaveIntoEditor 的差异：跳过数据源自动更新与图标预加载
 * （快照来自已在编辑中的房主，数据源合并结果已含在其内；图标随渲染懒加载），
 * 也不触碰 visitorMode 等宿主层装配。
 * 车站样式脚本嵌入存档本体，快照内含完整代码，必须在此加载沙箱样式。
 */
export function reloadSaveFromSnapshot(raw: unknown): void {
    const saveStore = useSaveStore()
    const resetterStore = useResetterStore()
    const undoStore = useUndoStore()
    saveStore.save = normalizeSave(raw)
    bumpSaveDataRevision()  // 整档替换属真实数据变化：递增数据版本（未保存判据）
    bumpToolDataEpoch()
    resetterStore.resetDerivedStores()
    saveStore.ensureLinesOrdered()
    useStaStyleStore().ensureAllLoaded().catch(e => console.warn('[staStyle] 快照装填后样式加载失败：', e))
    useTagStyleStore().ensureAllLoaded().catch(e => console.warn('[tagStyle] 快照装填后样式加载失败：', e))
    useCustomToolStore().ensureAllLoaded().catch(e => console.warn('[customTool] 快照装填后工具加载失败：', e))
    // undo 基线：整档替换后历史不可信，重建基线
    undoStore.clear()
    undoStore.push(saveStore.save)
    // 快照整档重建必须立即呈现（蒙层期间用户在等），无视活跃期抑制
    // 先刷新画布 block 状态（否则画布不存在），下一个 tick 再进行渲染
    useCvsBlocksControlStore().refreshBlocks()
    nextTick(()=>{
        useRemoteRenderScheduler().renderNow()
    })
}

/**
 * 保存前的 core 侧处理：配置写回存档 + 站名坐标截断，返回可序列化的 Save。
 * 压缩/序列化与上传仍由宿主负责。
 */
export function prepareSavePayload(): Save | undefined {
    const configStore = useConfigStore()
    const saveStore = useSaveStore()
    configStore.writeConfigToSave()
    // “自动站名位置”添加时未截断小数点，这里亡羊补牢一下，保存前截断所有站名位置
    saveStore.save?.points.forEach(pt => {
        if (pt.nameP)
            coordRound(pt.nameP)
    })
    return saveStore.save
}
