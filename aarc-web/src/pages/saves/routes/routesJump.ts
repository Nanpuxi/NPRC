// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { RouteLocationRaw } from "vue-router"
import { mySavesName, saveDiffsName, searchSaveName, saveFoldersName, userFavoritesName, recycleBinName } from "./routesNames"

export const useSavesRoutesJump = ()=>{
    function mySavesRoute():RouteLocationRaw{
        return {
            name:mySavesName
        }
    }
    function someonesSavesRoute(uid:number):RouteLocationRaw{
        return {
            name:mySavesName,
            params:{
                uid 
            }
        }
    }
    function searchSaveRoute(search?:string, orderby?:string):RouteLocationRaw{
        return {
            name:searchSaveName,
            query:{
                s:search,
                o:orderby
            }
        }
    }
    function saveDiffsRoute(saveId?:number, userId?:number){
        return {
            name:saveDiffsName,
            query:{
                saveId,
                userId
            }
        }
    }
    function saveFoldersRoute(folderId?:number):RouteLocationRaw{
        return {
            name:saveFoldersName,
            params:{
                folderId: folderId || undefined
            }
        }
    }
    function userFavoritesRoute(group?:string):RouteLocationRaw{
        return {
            name:userFavoritesName,
            params:{
                group: group || undefined
            }
        }
    }
    function recycleBinRoute():RouteLocationRaw{
        return {
            name:recycleBinName
        }
    }
    return { mySavesRoute, someonesSavesRoute, searchSaveRoute, saveDiffsRoute, saveFoldersRoute, userFavoritesRoute, recycleBinRoute }
}