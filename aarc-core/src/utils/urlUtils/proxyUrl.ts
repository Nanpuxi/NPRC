// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { getCoreConfig } from "aarc-core/app/coreConfig"

/**
 * 按需进行代理url转换（如果同源则不转换）  
 * 参考：AARC.WebApi/Controllers/System/ProxyController.cs
 * @param url 原url
 * @param type 代理类型
 * @returns 代理url
 */
export function convertToProxyUrlIfNeeded(url: string, type:'icon'|'json') {
    if (url.startsWith('/'))
        return url
    // 单元测试在 Node.js 环境运行，window 不存在，直接返回原 url
    if (typeof window === 'undefined') {
        return url
    }
    const origin = window.location.origin
    if (url.startsWith(origin)) {
        return url
    }
    const encoded = encodeURIComponent(url)
    const baseUrl = getCoreConfig().apiUrlBase
    return `${baseUrl}/proxy/${type}/${encoded}`
}

/**
 * 将代理 URL 还原为原始 URL
 * 用于 SVG 导出等场景：导出文件脱离当前服务端后，/proxy/icon/... 无法访问
 * @param content 包含代理 URL 的文本（如 SVG 字符串）
 * @param type 代理类型
 * @returns 还原后的文本
 */
export function restoreUrlFromProxyIfNeeded(content: string, type: 'icon' | 'json'): string {
    const regex = new RegExp(`(?:https?://[^"'\\s<>]+)?/proxy/${type}/([^"'\\s<>]+)`, 'g')
    return content.replace(regex, (match, encoded: string) => {
        try {
            return decodeURIComponent(encoded)
        } catch {
            return match
        }
    })
}