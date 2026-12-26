// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { GitInfo } from "./gitInfo";

// 缓存变量，用于存储第一次获取的数据
let cachedGitInfo: GitInfo | null = null;

/**
 * 获取git信息的函数（实现懒加载功能）
 * @returns Promise<GitInfo | undefined> git信息对象；宿主未提供 gitInfo.json 时返回 undefined
 * @description 该函数会在第一次调用时从/gitInfo.json获取数据并缓存（由宿主在 dev/build 前生成到 public 下），
 * 后续调用直接返回缓存数据，避免重复请求；获取失败时返回 undefined，调用方应隐藏对应 UI
 */
export const getGitInfo = async (): Promise<GitInfo | undefined> => {
  if (cachedGitInfo) {
    return cachedGitInfo;
  }

  try {
    const response = await fetch('/gitInfo.json', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    const gitInfo: GitInfo = await response.json();
    cachedGitInfo = gitInfo;
    return gitInfo;
  } catch {
    return undefined;
  }
};
