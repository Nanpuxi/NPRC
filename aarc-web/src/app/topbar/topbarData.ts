// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { mySavesName, saveToolsName, searchSaveName, saveFoldersName, saveWarnsName, userFavoritesName, recycleBinName } from "@/pages/saves/routes/routesNames";
import { TopbarModel, TopbarModelItem } from "./topbarModel";
import { aboutName, loginName, userCreditName, userHistoriesName, userListName } from "@/pages/identities/routes/routesNames";
import { faq } from "@/pages/homes/routes/routesNames";
import { userFileList, userFileMarket } from "@/pages/files/routes/routesNames";
import { useUserListLocalConfigStore } from "../localConfig/userListLocalConfig";
import { agplNoticeName, clientDownloadName, deriveMetroShuttleName, deriveRailchessName, deriveWikiName, donorsName, forkAarcName, sponsorWxName, abnormalSaveName, staStyleAuthoringName, tagStyleAuthoringName, decouplingUpstreamAlertName } from "@/pages/etc/routes/routesNames";
import { colorSetAuthoringName } from "@/pages/colorSetAuthoring/routes/routesNames";

const isFork = import.meta.env.VITE_IsFork == "true"

export async function getTopbarData(): Promise<TopbarModel> {
    const userList = useUserListLocalConfigStore()
    const items: TopbarModelItem[] = [
        {
            title: "主页",
            link: "/",
        },
        {
            title: "作品",
            children: [
                {
                    title: "我的作品",
                    link: { name: mySavesName }
                },
                {
                    title: "我的目录",
                    link: { name: saveFoldersName }
                },
                {
                    title: "我的收藏",
                    link: { name: userFavoritesName }
                },
                {
                    title: "搜索作品",
                    link: { name: searchSaveName }
                },
                {
                    title: "问题提醒",
                    link: { name: saveWarnsName }
                },
                {
                    title: "回收站",
                    link: { name: recycleBinName }
                }
            ]
        },
        {
            title: "资源",
            children: [
                {
                    title: "我的资源",
                    link: { name: userFileList }
                },
                {
                    title: "资源广场",
                    link: { name: userFileMarket }
                },
                {
                    title: "颜色库",
                    link: { name: colorSetAuthoringName }
                }
            ]
        }
    ]

    if(!isFork){
        items.push(
        {
            title: "衍生",
            children: [
                {
                    title: 'AARC 私服',
                    link: { name:forkAarcName }
                },
                {
                    title: 'AARC 本地版',
                    link: { name:clientDownloadName }
                },
                {
                    title: 'FCloud3 系统',
                    link: { name:deriveWikiName }
                },
                {
                    title: '多人在线轨交棋',
                    link: { name:deriveRailchessName }
                },
                {
                    title: 'MetroShuttle',
                    link: { name:deriveMetroShuttleName }
                },
                {
                    title: "更多工具",
                    link: { name: saveToolsName }
                }
            ]
        })
    }

    items.push(
        {
            title: "用户",
            children: [
                {
                    title: "用户列表",
                    link: { name: userListName }
                },
                {
                    title: "个人信息设置",
                    link: { name: userListName },
                    beforeJump: ()=>{
                        userList.openingSelfEdit = 'info'
                    }
                },
                {
                    title: "作品授权管理",
                    link: { name: userListName },
                    beforeJump: ()=>{
                        userList.openingSelfEdit = 'saveAuthGrant'
                    }
                },
                {
                    title: "资源授权管理",
                    link: { name: userListName },
                    beforeJump: ()=>{
                        userList.openingSelfEdit = 'fileAuthGrant'
                    }
                },
                {
                    title: "系统操作记录",
                    link: { name: userHistoriesName }
                },
                {
                    title: "信用分",
                    link: { name: userCreditName }
                },
                {
                    title: "关于",
                    link: { name: aboutName }
                }
            ]
        })

    if(!isFork){
        items.push({
            title: "文章",
            children: [
                {
                    title: "常见问题（旧）",
                    link: { name: faq }
                },
                {
                    title: "车站样式创作",
                    link: { name: staStyleAuthoringName }
                },
                {
                    title: "标签样式创作",
                    link: { name: tagStyleAuthoringName }
                },
                {
                    title: "许可证变更",
                    link: { name: agplNoticeName}
                },
                {
                    title: "九月架构大改",
                    link: { name: decouplingUpstreamAlertName }
                },
                {
                    title: "存档异常数据",
                    link: { name: abnormalSaveName }
                }
            ]
        })
    }

    if(!isFork){
        items.push({
            title: "资助",
            children: [
                {
                    title: "资助入口",
                    link: { name: sponsorWxName }
                },
                {
                    title: "特别鸣谢",
                    link: { name: donorsName }
                }
            ]
        })
    }
    
    // 登录必排在最后
    items.push({
        title: "登录",
        link: { name: loginName }
    })
    
    const model:TopbarModel = {
        items: items
    }
    return model;
}