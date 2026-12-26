// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Router } from "vue-router"
import NotFoundPage from "@/pages/NotFoundPage.vue"
import LocalHome from "@/pages/local/LocalHome.vue"
import LocalEditor from "@/pages/local/LocalEditor.vue"
import { editorName, editorParamNameSaveId } from "@/pages/editors/routes/routesNames"

export function routerSetup(router:Router){
    router.addRoute({
        path: '/:pathMatch(.*)*',
        component: NotFoundPage
    })
    router.addRoute({ path: "/", component: LocalHome, name: "home" })
    router.addRoute({
        path: `/Editor/:${editorParamNameSaveId}`,
        props: true,
        component: LocalEditor,
        name: editorName
    })
}
