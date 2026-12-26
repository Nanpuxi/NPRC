// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { UserType } from "@/app/com/apiGenerated"

export function userTypeReadable(t?:UserType){
    if(t===UserType.Admin)
        return '管理'
    if(t===UserType.Member)
        return '正式用户'
    return '游客'
}

// 注册功能开关，与后端appsettings.json的Register节点对应，需保持一致
const registerEnabled = import.meta.env.VITE_RegisterEnabled !== 'false' // 未配置时默认开放
const registerRequireUserType = Number(import.meta.env.VITE_RegisterRequireUserType) || 0 // 未配置时默认0

/**
 * 当前用户是否可以注册
 * @param userId 当前用户Id（未登录为0或undefined）
 * @param userType 当前用户Type
 */
export function canRegister(userId?:number, userType?:UserType):boolean{
    if(!registerEnabled)
        return false
    if(registerRequireUserType <= UserType.Tourist)
        return true
    if(!userId)
        return false
    return (userType ?? 0) >= registerRequireUserType
}