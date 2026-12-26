# 前端环境变量
## 文件说明
- `.env`：基础配置
- `.env.development`：本地调试配置
- `.env.production`：生产构建配置
- `VITE_BASE_PATH`：静态站点发布在子路径时设置，例如 `/my-repository/`；GitHub Actions 会自动设置

## 本地覆盖

如需临时覆盖配置，可创建以下文件之一：

```text
.env.development.local
.env.production.local
```

`.local` 文件已被 git 忽略，不会提交到仓库。

本项目无需配置后端 URL、API、账号或数据库。