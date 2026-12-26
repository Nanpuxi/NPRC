// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 录制画布 drawImage/pattern 的图片缓存（docs/diy-sta-style 约束 5）。
 * 自 staStyle/imgCache 下沉为领域无关机制（2026-10-28 批次 A，docs/diy-tag-style §4.1）：
 * 录制指令里图片以 data URL 字符串表达（校验器限制为 data:image/*;base64），
 * 回放/执行时经本缓存解码为真实图像源；解码异步，期间 getRecImage 返回
 * undefined（该笔 drawImage 跳过），解码完成后通过 onRecImageReady 通知宿主，
 * 宿主 bump recVersion + 重绘让缺图的录制重放。
 * 浏览器环境用内建 Image 解码；node/lab 环境经 setRecImageLoader 注入
 * （如 @napi-rs/canvas 的 Image，data URL 同步解码）。
 */

export type RecImageLoader = (dataUrl: string, onReady: () => void) => CanvasImageSource | undefined

let customLoader: RecImageLoader | undefined

/** 浏览器内建解码器：data URL 经 Image 异步解码，就绪后由 onReady 入缓存 */
const autoLoader: RecImageLoader | undefined = typeof Image === 'undefined'
    ? undefined
    : (dataUrl, _onReady) => {
        const img = new Image()
        img.onload = () => {
            cache.set(dataUrl, img)
            notifyReady()
        }
        img.src = dataUrl
        return undefined
    }

const cache = new Map<string, CanvasImageSource | null>()
const readyCbs = new Set<() => void>()

function notifyReady(){
    for(const cb of [...readyCbs])
        cb()
}

/** 注入/更换解码器（node/lab 侧用；浏览器侧缺省使用内建 Image 解码） */
export function setRecImageLoader(loader: RecImageLoader | undefined){
    customLoader = loader
    cache.clear()
}

/** 订阅图片解码完成；返回注销函数。宿主据此 bump recVersion + 触发重绘 */
export function onRecImageReady(cb: () => void): () => void {
    readyCbs.add(cb)
    return () => { readyCbs.delete(cb) }
}

/** 取图：未解码/解码中返回 undefined（调用方跳过该笔 drawImage） */
export function getRecImage(dataUrl: string): CanvasImageSource | undefined {
    const hit = cache.get(dataUrl)
    if(hit !== undefined)
        return hit ?? undefined
    const loader = customLoader ?? autoLoader
    if(!loader)
        return undefined
    const img = loader(dataUrl, () => {
        if(img)
            cache.set(dataUrl, img)
        notifyReady()
    })
    cache.set(dataUrl, img ?? null)
    return img ?? undefined
}

/** 清空缓存（测试用） */
export function clearRecImageCache(){
    cache.clear()
}
