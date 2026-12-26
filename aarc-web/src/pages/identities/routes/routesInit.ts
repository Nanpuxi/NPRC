// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Router } from "vue-router";
import Login from "../Login.vue";
import Register from "../Register.vue";
import { addToRouter } from "@/app/router/addToRouter";
import { aboutName, loginName, passwordResetName, passwordResetQAEditName, registerName, ssoCallbackName, userCreditName, userEmailBindName, userHistoriesName, userListName, userUpgradeToMemberName } from "./routesNames";
import UserList from "../UserList.vue";
import About from "../About.vue";
import UserHistories from "../UserHistories.vue";
import UserCredit from "../UserCredit.vue";
import UserEmailBind from "../UserEmailBind.vue";
import PasswordReset from "../PasswordReset.vue";
import PasswordResetQAEdit from "../PasswordResetQAEdit.vue";
import UserUpgradeToMember from "../UserUpgradeToMember.vue";
import SsoCallback from "../SsoCallback.vue";

export function addIdentitiesPages(r:Router){
    addToRouter(r, routes);
}

const routes = [
    {
        path:"/Login/:backAfterSuccess?",
        component:Login,
        props:true,
        name:loginName
    },
    {
        path:"/Register",
        component:Register,
        name:registerName
    },
    {
        path:"/UserList",
        component:UserList,
        name:userListName
    },
    {
        path:"/UserHistories",
        component:UserHistories,
        name:userHistoriesName
    },
    {
        path:"/UserCredit",
        component:UserCredit,
        name:userCreditName
    },
    {
        path:"/UserEmailBind",
        component:UserEmailBind,
        name:userEmailBindName
    },
    {
        path:"/PasswordReset",
        component:PasswordReset,
        name:passwordResetName
    },
    {
        path:"/PasswordResetQAEdit",
        component:PasswordResetQAEdit,
        name:passwordResetQAEditName
    },
    {
        path:"/UserUpgradeToMember/:mode?",
        component:UserUpgradeToMember,
        name:userUpgradeToMemberName
    },
    {
        path:"/About",
        component:About,
        name:aboutName
    },
    {
        path:"/SsoCallback",
        component:SsoCallback,
        name:ssoCallbackName
    }
]