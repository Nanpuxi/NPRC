// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { PopCallback } from "aarc-core/components/common/types/pop";
import { WaitCallback } from "aarc-core/components/common/types/wait";
import { CloudSvgUploader, initCloudSvgUploader } from "aarc-core/models/save/cloudSvgOps";
import { SaveInfoProvider, initSaveInfoProvider, FileSaver, initFileSaver } from "aarc-core/components/sidebars/export/composables/useImageExport";
import { SiteLinks, initSiteLinks } from "aarc-core/app/siteLinks";
import { RouteGuardRegistrar, initRouteGuardRegistrar } from "aarc-core/utils/eventUtils/preventLeavingUnsaved";
import { UserFileResourceUploader, initUserFileUploader } from "aarc-core/models/save/lineStyleResourceOps";
import { useUniqueComponentsStore } from "aarc-core/app/globalStores/uniqueComponents";

/**
 * core 需要宿主提供的服务汇总（decoupling-step17.md 工作包 B）。
 * 新增宿主（如 tauri）时实现本接口即完成装配 checklist；
 * 各 init* 低层入口保留，可单独调用（见 aarc-core/README.md）。
 */
export interface CoreHostServices {
    /** 全局弹窗 */
    pop: PopCallback
    /** 等待遮罩 */
    wait: WaitCallback
    /** 云端SVG上传；不注入则"云端SVG"配置区隐藏 */
    cloudSvgUploader?: CloudSvgUploader
    /** 存档信息读取（导出图片用）；不注入则导出文件名退化为存档id */
    saveInfo?: SaveInfoProvider
    /** 文件保存（导出落盘）；不注入则使用浏览器 <a download> 下载兜底（tauri 等 webview 下载不可靠的宿主应注入） */
    fileSaver?: FileSaver
    /** 站点内链接；不注入则对应链接隐藏 */
    siteLinks?: SiteLinks
    /** “未保存离开”路由守卫；无路由的宿主可不注入（window.onbeforeunload 部分由 core 自理） */
    routeGuardRegistrar?: RouteGuardRegistrar
    /** UserFile 资源上传（线路样式/车站样式/文本标签样式分享）；不注入则编辑器内隐藏"上传为资源"入口 */
    userFileResourceUploader?: UserFileResourceUploader
}

/** 一次性注册全部宿主服务（内部依次调用既有各 init*） */
export function initCoreHostServices(services: CoreHostServices) {
    useUniqueComponentsStore().initCallbacks({
        popCallback: services.pop,
        waitCallback: services.wait
    })
    if (services.cloudSvgUploader)
        initCloudSvgUploader(services.cloudSvgUploader)
    if (services.saveInfo)
        initSaveInfoProvider(services.saveInfo)
    if (services.fileSaver)
        initFileSaver(services.fileSaver)
    if (services.siteLinks)
        initSiteLinks(services.siteLinks)
    if (services.routeGuardRegistrar)
        initRouteGuardRegistrar(services.routeGuardRegistrar)
    if (services.userFileResourceUploader)
        initUserFileUploader(services.userFileResourceUploader)
}
