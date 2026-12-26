// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Router, RouteRecordRaw } from "vue-router";
import { addToRouter } from "@/app/router/addToRouter";
import { editorName, editorParamNameSaveId, kickedName } from "./routesNames";
import { encodeSaveId, shouldEncodeSaveId } from "@/utils/dataUtils/saveIdCodec";
import Editor from "../Editor.vue";
import Kicked from "../Kicked.vue";

export function addEditorsPages(r:Router){
    addToRouter(r, routes);
}

const routes: RouteRecordRaw[] = [
    {
        path:`/Editor/:${editorParamNameSaveId}`,
        props:true,
        component: Editor,
        name:editorName,
        beforeEnter: to => {
            // 旧版纯数字 id 链接：id 达到编码阈值时自动跳转为新版编码链接；低于阈值保持旧URL直接打开
            const raw = to.params[editorParamNameSaveId]
            if(typeof raw !== 'string' || !/^\d{1,9}$/.test(raw))
                return
            const id = parseInt(raw)
            if(shouldEncodeSaveId(id)){
                return {
                    name: editorName,
                    params: { [editorParamNameSaveId]: encodeSaveId(id) },
                    query: to.query
                }
            }
        }
    },
    {
        path:`/Kicked`,
        component: Kicked,
        name:kickedName
    }
]