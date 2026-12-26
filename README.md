<img src="https://aarc.jowei19.com/aarc-logo.svg" width="150px" style="display:block;margin:auto"/>

<div style="text-align:center;margin-top:15px">
<div style="font-size:22px">先进型抽象线路图画布</div>
Advanced Abstract Route Canvas
</div>

## 纯前端版本

当前版本是静态前端应用，不需要 ASP.NET Core、数据库、登录或服务端 API。用户在浏览器中编辑，点击保存后会直接下载 `.aarc.json` 工程文件；重新打开时可在编辑器中导入该 JSON 文件。

## 在线使用与部署

GitHub Actions 工作流位于 `.github/workflows/deploy-pages.yml`。将仓库推送到 `main` 或 `master` 后，工作流会构建静态站点并发布到 GitHub Pages。首次部署需在仓库 Settings → Pages 中将 Build and deployment 来源设为 GitHub Actions。

本地开发与构建说明见 [aarc-web/README.md](aarc-web/README.md)。

## 项目地址
[Gitee（本体）](https://gitee.com/au114514/aarc)  
[Github（自动同步镜像）](https://github.com/Aurouscia/aarc)  
- 参与贡献：请查看本文件下面的[贡献代码](#贡献代码)部分
- 寻求帮助：请查看本文件下面的[帮助](#帮助)部分
- 给予鼓励：请在github上给我点个⭐️star，非常感谢！

## 主要功能
- 绘制线条角度为45度整数倍的线路图，以及车站、水体、出站换乘、线路列表等内容
- 客户端跨平台：支持在所有类型设备（PC/平板/手机）上进行编辑，可双指或滚轮缩放视角

## Roadmap
见 http://aarc.jowei19.com 的首页

## 架构
- Vue 3 + Vite + TypeScript
- `aarc-core`：编辑器绘制、交互和工程数据模型
- 浏览器本地导入/导出 JSON；不上传工程内容，也不提供账户、云存档或多人协作功能

## 贡献代码
- 本项目可单独启动和构建前端，请参考 [aarc-web/README.md](aarc-web/README.md)
- 请**与作者充分qq沟通后**再修改代码和提出pr，避免做浪费时间的无用功，作者有义务避免代码库野蛮生长，所以会拒绝计划之外的pr
- 请查看项目根目录的`commit-msg.mjs`，并按照其中的指示设置git钩子，确保提交信息符合conventional commits规范
- 与作者交流，请加本文件[帮助](#帮助)部分中可以联系作者的那个qq群

## 帮助
**使用遇到问题，请加qq群 1083848751 联系作者或其他用户**

## 许可证
- **AGPLv3**（GNU Affero General Public License v3.0）
- 可修改源码
- 衍生版本（包括以网络服务形式提供）必须按同一许可证开源
- 可商用
- 必须保留版权信息
- 作者免责

版权所有© 2024-2026 Au(Aurouscia/au114514)