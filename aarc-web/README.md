# AARC 前端

当前站点是纯静态前端，不需要启动后端或配置数据库。编辑器在浏览器内处理工程数据；点击保存会下载 `.aarc.json` 文件，使用“打开工程 JSON”可再次导入。

## 开发

需要 Node.js 24 和 pnpm 11：

```bash
pnpm install
pnpm --filter aarc-web dev
```

进入首页后新建工程，或进入编辑器导入已有的 `.json` 工程文件。编辑时使用左下角“保存”或右上角“下载 JSON”，也可使用 `Ctrl+S`（macOS 为 `Cmd+S`）。

## 静态构建

```bash
pnpm --filter aarc-web build-static
```

产物位于 `aarc-web/dist/`。部署到 GitHub Pages 时，GitHub Actions 会自动为仓库路径设置 Vite `base` 并部署静态产物。工作流配置见 `.github/workflows/deploy-pages.yml`。

也可在其他静态托管平台构建，默认资源路径为 `/`；若站点发布在子路径，构建前设置 `VITE_BASE_PATH`，例如：

```bash
VITE_BASE_PATH=/my-repository/ pnpm --filter aarc-web build-static
```

## 工程文件说明

- 工程数据保留在用户设备上，不会上传到站点。
- 导入只接受 JSON 对象；原工程文件不会被覆盖，保存会下载一个新的 `.aarc.json` 文件。
- 图像导出仍由浏览器完成。工程内引用的外部图片仍需要浏览器可以访问其来源。
