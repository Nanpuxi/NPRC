# Web 集成说明

当前静态应用只使用 `src/main.ts` → `src/app/router/routerSetup.ts` 注册的本地编辑路由，不装配服务端 API、SignalR 或账户系统。

此目录内原有的 API/SignalR 文件属于停用的在线服务实现，不进入静态应用入口，也不是安装、类型检查或部署所需文件。不要在新的本地编辑流程中重新引入它们。