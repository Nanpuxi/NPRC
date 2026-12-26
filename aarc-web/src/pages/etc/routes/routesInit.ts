// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Router } from "vue-router";
import { addToRouter } from "@/app/router/addToRouter";
import { sponsorWxName, donorsName, deriveWikiName, deriveRailchessName, deriveMetroShuttleName, forkAarcName, decouplingUpstreamAlertName, clientDownloadName, agplNoticeName, staStyleAuthoringName, tagStyleAuthoringName, abnormalSaveName } from "./routesNames";
import SponsorWx from "../SponsorWx.vue";
import Donors from "../Donors.vue";
import DeriveWiki from "../DeriveWiki.vue";
import DeriveRailchess from "../DeriveRailchess.vue";
import DeriveMetroShuttle from "../DeriveMetroShuttle.vue";
import ForkAarc from "../ForkAarc.vue";
import DecouplingUpstreamAlert from "../DecouplingUpstreamAlert.vue";
import ClientDownload from "../ClientDownload.vue";
import AgplNotice from "../AgplNotice.vue";
import StaStyleAuthoring from "../StaStyleAuthoring.vue";
import TagStyleAuthoring from "../TagStyleAuthoring.vue";
import AbnormalSave from "../AbnormalSave.vue";

export function addEtcPages(r: Router) {
    addToRouter(r, routes);
}

const routes = [
    {
        path: "/sponsor-wx",
        component: SponsorWx,
        name: sponsorWxName
    },
    {
        path: "/donors",
        component: Donors,
        name: donorsName
    },
    {
        path: "/derive-wiki",
        component: DeriveWiki,
        name: deriveWikiName
    },
    {
        path: "/derive-railchess",
        component: DeriveRailchess,
        name: deriveRailchessName
    },
    {
        path: "/derive-metroshuttle",
        component: DeriveMetroShuttle,
        name: deriveMetroShuttleName
    },
    {
        path: "/fork-aarc",
        component: ForkAarc,
        name: forkAarcName
    },
    {
        path: "/decoupling-upstream-alert",
        component: DecouplingUpstreamAlert,
        name: decouplingUpstreamAlertName
    },
    {
        path: "/client-download",
        component: ClientDownload,
        name: clientDownloadName
    },
    {
        path: "/agpl-notice",
        component: AgplNotice,
        name: agplNoticeName
    },
    {
        path: "/sta-style-authoring",
        component: StaStyleAuthoring,
        name: staStyleAuthoringName
    },
    {
        path: "/tag-style-authoring",
        component: TagStyleAuthoring,
        name: tagStyleAuthoringName
    },
    {
        path: "/abnormal-save",
        component: AbnormalSave,
        name: abnormalSaveName
    }
]
