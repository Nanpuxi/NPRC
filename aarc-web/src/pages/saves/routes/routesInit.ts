// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Router } from "vue-router";
import MySaves from "../MySaves.vue";
import SaveWarns from "../SaveWarns.vue";
import { addToRouter } from "@/app/router/addToRouter";
import { mySavesName, saveDiffsName, saveToolsName, searchSaveName, saveFoldersName, saveWarnsName, userFavoritesName, recycleBinName } from "./routesNames";
import SearchSave from "../SearchSave.vue";
import SaveTools from "../SaveTools.vue";
import SaveDiffs from "../SaveDiffs.vue";
import SaveFolders from "../SaveFolders.vue";
import UserFavorites from "../UserFavorites.vue";
import RecycleBin from "../RecycleBin.vue";

export function addSavesPages(r:Router){
    addToRouter(r, routes);
}

const routes = [
    {
        path:"/Saves/Warns",
        component:SaveWarns,
        name:saveWarnsName
    },
    {
        path:"/Saves/Mine/:uid?",
        component:MySaves,
        name:mySavesName,
        props:true
    },
    {
        path:"/Saves/Search",
        component:SearchSave,
        name:searchSaveName
    },
    {
        path:"/Saves/Tools",
        component:SaveTools,
        name:saveToolsName
    },
    {
        path:"/Saves/SaveDiffs",
        component:SaveDiffs,
        name:saveDiffsName
    },
    {
        path:"/Saves/Folders/:folderId?",
        component:SaveFolders,
        name:saveFoldersName,
        props:true
    },
    {
        path:"/Saves/Favorites/:group?",
        component:UserFavorites,
        name:userFavoritesName,
        props:true
    },
    {
        path:"/Saves/RecycleBin",
        component:RecycleBin,
        name:recycleBinName
    }
]