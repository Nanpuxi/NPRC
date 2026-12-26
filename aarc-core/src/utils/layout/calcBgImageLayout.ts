// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export interface BgImageLayoutConfig {
    width?: number;
    height?: number;
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    opacity?: number;
}

export interface BgImageLayoutResult {
    left: number;
    top: number;
    width: number;
    height: number;
    opacity: number;
}

/**
 * 计算背景图片在画布上的布局（左、上、宽、高）
 * @param cfg - 用户配置
 * @param cvsWidth - 画布宽度
 * @param cvsHeight - 画布高度
 * @param imgNaturalWidth - 图片原始宽度
 * @param imgNaturalHeight - 图片原始高度
 */
export function calcBgImageLayout(
    cfg: BgImageLayoutConfig,
    cvsWidth: number,
    cvsHeight: number,
    imgNaturalWidth: number,
    imgNaturalHeight: number
): BgImageLayoutResult | undefined {
    const whRatio = imgNaturalWidth / imgNaturalHeight;
    if (!whRatio || isNaN(whRatio)) {
        return undefined;
    }

    let { width, height, left, right, top, bottom } = cfg;

    // 计算逻辑与原来保持一致
    if (!width && typeof left === 'number' && typeof right === 'number') {
        width = cvsWidth - left - right;
    }
    if (!height && typeof top === 'number' && typeof bottom === 'number') {
        height = cvsHeight - top - bottom;
    }
    if (!width && height) {
        width = height * whRatio;
    }
    if (!height && width) {
        height = width / whRatio;
    }
    if (typeof left !== 'number' && typeof width === 'number' && typeof right === 'number') {
        left = cvsWidth - width - right;
    }
    if (typeof top !== 'number' && typeof height === 'number' && typeof bottom === 'number') {
        top = cvsHeight - height - bottom;
    }

    return {
        left: left ?? 0,
        top: top ?? 0,
        width: width ?? cvsWidth,
        height: height ?? cvsHeight,
        opacity: (cfg.opacity ?? 100) / 100
    };
}
