// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import Bowser from "bowser"
import { defineStore } from "pinia"
import { computed, ref } from "vue"

export const useBrowserInfoStore = defineStore('browserInfo',()=>{
    const ua = typeof window !== 'undefined' ? window.navigator.userAgent : ''
    //Bowser.parse 不接受空ua；无窗口环境（如单元测试）下为 undefined
    const browserInfo = ref<ReturnType<typeof Bowser.parse>|undefined>(ua ? Bowser.parse(ua) : undefined)
    const isWebkit = computed<boolean>(()=>browserInfo.value?.engine.name?.toLowerCase()=='webkit')
    const isWindows = computed<boolean>(()=>browserInfo.value?.os.name?.toLowerCase()=='windows')
    const isMobile = computed<boolean>(()=>{
        const type = browserInfo.value?.platform.type ?? ''
        return type.toLowerCase().includes('mobile')
    })
    const isIPhoneOrIPad = computed<boolean>(()=>{
        const vendor = browserInfo.value?.platform.vendor ?? ''
        const type = browserInfo.value?.platform.type ?? ''
        const isApple = vendor.toLowerCase().includes('apple')
        const isMobile = type.toLowerCase().includes('mobile')
        const isTablet = type.toLowerCase().includes('tablet')
        return isApple && (isMobile || isTablet)
    })
    const isBaiduApp = ua.includes('baiduboxapp')
    const isQQBuiltIn = ua.includes(' QQ/')
    const isWxBuiltIn = ua.includes('MicroMessenger')
    return {
        browserInfo,
        isWebkit,
        isWindows,
        isMobile,
        isIPhoneOrIPad,
        ua,
        isBaiduApp,
        isQQBuiltIn,
        isWxBuiltIn
    }
})