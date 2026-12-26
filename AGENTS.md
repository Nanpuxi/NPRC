# AARC 项目 Agent 指南

## 项目结构

- `AARC.WebApi/`：ASP.NET Core 后端（解决方案入口 `AARC.slnx`），后端专题文档在 `AARC.WebApi/docs/`（如 `save-compression-migration.md`：存档压缩性能问题与存量数据迁移方案）
- `AARC.Collab/`：多人协作核心类库（房间管理器、DTO、`CollabException`，零外部依赖）；SignalR Hub 与快照 Controller 胶水层留在 `AARC.WebApi/Services/Collab/`
- `AARC.Collab.Test/`：协作核心并发语义测试（xUnit）
- `AARC.WebApi.Test/`：WebApi 侧测试（xUnit，当前覆盖存档大小限制与 diff 截断）
- `AARC.Diff/`、`AARC.Diff.Test/`：C# diff 类库及其测试
- `aarc-core/`：前端编辑器核心包（见下文"前端 workspace"）
- `aarc-web/`：前端站点包（见下文"前端 workspace"），内含 `docs/decoupling/decoupling.md`（core/web 拆分方案与进度）
- `Dockerfile`：完整构建（前端 + 后端）

## 启动 WebApi 服务

如果需要用 CLI 启动 WebApi 服务，应该先查看 `AARC.WebApi/Properties/launchSettings.json`，使用其中的 **"http"** profile 的端口启动服务。

当前 "http" profile 配置：
- URL: `http://localhost:5250`
- 环境变量: `ASPNETCORE_ENVIRONMENT=Development`

启动命令示例：
```bash
cd AARC.WebApi
ASPNETCORE_ENVIRONMENT=Development dotnet run --urls "http://localhost:5250"
```

## 启动前端服务

- 如果用户当前没有 node：提示用户安装 node（Node.js 24，见 https://nodejs.org/zh-cn/download ）。
- 前端用 corepack 提供 pnpm（nvm 的 pnpm 入口委托给 corepack，版本由 `%LOCALAPPDATA%\node\corepack\lastKnownGood.json` 决定），**必须固定为 pnpm 11**（engines 要求 `>=11 <12`）。如果 `pnpm -v` 不是 11.x，使用以下命令切换，不要用 `npm install -g pnpm`：

```bash
corepack prepare pnpm@11 --activate
```

如果下载失败（registry 不可达），先设置国内镜像再重试：

```bash
COREPACK_NPM_REGISTRY=https://registry.npmmirror.com corepack prepare pnpm@11 --activate
```

- 启动前端：

```bash
pnpm --filter aarc-web dev
```

## 改动 cs 代码后

对 cs 文件或 csproj 文件进行任何改动后，运行 `dotnet build` 确保没有构建问题

输出到临时目录验证，该目录已 ignore，验证完成后无需清理：
```bash
dotnet build AARC.WebApi/AARC.WebApi.csproj -o temp-build
```

如果 dotnet 版本与项目所需的对不上（项目目标框架与默认 `dotnet` 命令的版本不符，例如 build 能过但 `dotnet test` 报缺运行时）：先检查 brew 的包目录是否有对应版本（如 `/opt/homebrew/opt/dotnet@<major>/bin/dotnet`），找到则直接用它运行命令。如果当前并非 macOS 环境，或者 brew 目录内依然找不到对应版本，再向用户汇报“缺少环境”。

如果发生了 api 变动：需要运行`gen-ts-client.ps1`或`gen-ts-client.sh`，以重新生成ts客户端代码

## 改动前端代码后

对 vue、ts、json 文件进行任何改动后，运行 type-check 确保没有类型问题。注意**根目录没有 `type-check` 脚本**，需在包目录内运行 `pnpm type-check`，或在根目录按包指定：

```bash
pnpm --filter aarc-web type-check    # 改动 aarc-web 后
pnpm --filter aarc-core type-check   # 改动 aarc-core 后
```

## 改动 save.ts 后

`AARC.WebApi/Services/Saves/SaveDiffService.cs` 的 `CreateOptions()` 与 `save.ts`/`config.ts` 的 JSON 结构绑定（keyed/long 数组配置）。对 `save.ts` 的任何改动，都必须检查是否需要对 `SaveDiffService.cs` 做同步改动，并向用户明确汇报结论：**已同步改动** 或 **无需同步改动**。

注意区分：
- `save.ts` **顶层**新增数组、或 `config` 下（含嵌套对象如 `config.lineGroupDefault`）新增数组——必须同步注册到 `CreateOptions()`，否则 diff 时命中短数组兜底抛 `DiffException`
- 键控数组**元素内部**（`points`/`lines`/`lineGroups` 等条目的属性）新增数组——无需配置，走 `DiffKeyedObjReplace` 整体比对

另：对 `save.ts`/`config.ts` 的任何字段级改动（新增、重命名、删除，含各元素类型内部），都必须同步 `aarc-core/src/models/save/saveSchema.ts` 的字段白名单——"修复存档"功能（`saveSanitize.ts`，入口在编辑器杂项配置 EtcConfig.vue）依据该白名单清除存档中数据结构之外的异常字段。白名单的每个 props 节点都以 `propsOf<T>()` 包裹、键被约束为接口 `T` 的键全集，**不同步会直接 type-check 报错**（抄错字段名、漏同步均如此）；同步时按报错提示补/删对应节点即可。

## 新增代码文件后

新增任何代码文件（cs/ts/vue/scss/css/rs）后，运行版权头脚本，确保新文件自创建起就带有版权与 AGPLv3 义务提示：

```bash
node scripts/add-license-headers.mjs --write
```

脚本幂等，已有头的文件自动跳过/更新。`--check` 模式可用于 CI 检查（缺头时退出码 1）。

## 前端 workspace

前端位于 pnpm-workspace 中（根 `pnpm-workspace.yaml`），包含三个包：
- `aarc-core`：编辑器核心（Cvs/Menu 及其依赖闭包、单元测试），以源码经 `exports` 通配导出，内部 import 一律用 `aarc-core/` 自引用，不依赖 web 侧任何东西
- `aarc-web`：站点（pages、router、API 层等），依赖 `aarc-core`（`workspace:*`）
- `aarc-tauri`：编辑器的最小 Tauri 宿主（浏览器 dev 与 `pnpm --filter aarc-tauri tauri:dev` 均可运行编辑器并本地保存；尚未做 fs 化），依赖 `aarc-core`（`workspace:*`），功能清单与实现步骤见其 README

在根目录或包目录内运行 pnpm 命令均可；在根目录时可用 `pnpm --filter <包名> <script>` 指定包。`aarc-web` 的 `test`/`test:run` 已透传到 `aarc-core`（测试随核心迁移）。core 需要宿主（web/未来 tauri）提供的功能清单及 web 对照实现见 `aarc-core/README.md`。详见 `aarc-web/docs/decoupling/decoupling.md`。

## 前端单元测试（aarc-core，vitest node 环境）

跑单个测试文件用 `cd aarc-core && pnpm vitest run <文件路径>`；不要写成 `pnpm --filter aarc-core test:run -- <文件>`（`--` 会被当成位置参数，过滤失效、跑成全量）。

写/改测试时反复踩过的坑：

- **node 环境没有 DOM**：store 里的 `document`（全局键盘监听等）用 `src/tests/helpers/domStub.ts` 的 `ensureDomStub()` 桩掉；`window`/`Image`/`fetch` 没有桩。隐蔽触发点：`normalizeSave` 的升级逻辑会给缺版本号的存档注入默认文本图标（url 以 `/` 开头），之后任何 `relaunchDerivedStores`（远程 op 应用、快照装填等）都会进 `iconStore.ensureAllLoaded` 访问 `window.location.origin` 而崩溃。测试构造 Save 时带 `meta: { textTagIconsVersion: 1 }` 可避免注入。
- **异步流程跨用例泄漏**：pinia 每用例重建（`createTestPinia`），store 闭包内的作废机制（如 `sessionEpoch`）随之失效，但模块级单例（如 `getCollabTransport()` 指向的 mock）已是新实例——上一用例遗留的后台异步循环会操作新 mock，表现为灵异断言失败或 unhandled rejection，且报错挂在别的用例头上。对策：mock 的失败/异常必须是**有限次**的（如"gap 只报一次"，不要永远失败）；会留下后台流程的用例，结束前用 `flush()`/`waitFor` 等其收尾。
- **改了全局时序参数要在 afterEach 还原**（如 `collabSessionTiming`），否则泄漏的流程会按生产时序（秒级轮询）长时间悬挂。
- **`void promise` 必须接 `.catch`**：vitest 会把未处理拒绝报为 "Vitest caught 1 unhandled error"，污染整个运行、掩盖真实失败位置。

测试输出默认已精简（`vitest.config.ts` 的 `silent: 'passed-only'`）：通过用例的 console 输出（`[初始化]`/`[协作]` 等日志）不打印，失败用例的保留。调试单个文件时可临时去掉该选项。

## DIY 脚本扩展文档（aarc-core/docs/diy*）

三类沙箱脚本扩展（车站样式 staStyle / 文字标签样式 tagStyle / 自定义工具 customTool）+ 共用参数机制的设计文档，按"公共入口 + 专科权威"组织：

```
aarc-core/docs/
├── diy/                    # 公共部分（后建的提取层）
│   ├── README.md           # 公共机制总览：四类扩展关系、沙箱信任边界/recordCanvas/
│   │                       #   参数机制/资源通道/lab 与 demo 工作台的权威指向、阅读路径
│   ├── authoring-common.md # 创作公共契约：交付物格式/验证闭环/输出纪律/公共常见坑
│   │                       #   （含类型间差异点：挂起姿势、空录制语义、ColorRef 有无）
│   ├── symmetry-sta-tag.md # staStyle/tagStyle 横向对比：同构机制/差异与设计取舍
│   │                       #   （含 2026-12-07 闪烁修复与对称性排查批次的修复记录）
│   ├── record-transform.md # 录制协议变换指令（save/restore/translate/rotate）
│   │                       #   实现文档：协议设计/性能论证/兼容性/批次步骤（已实施，含 hitQuad）
│   └── todo/               # 待办实施文档（每项含前提步骤/实施要点/后续步骤）：
│                           #   ①标签级链 ②sta参数恒参与合并(含复现测试) ③参数项来源/接管标注
├── diy-sta-style/          # 专科（多数机制的权威详细文档，被另两科复用）
│   ├── README.md           #   渲染解耦总设计（§4 API 设计、§5 沙箱集成是公共机制的权威源）
│   ├── sandbox.md          #   @aurouscia/sandbox-runner 集成设计（沙箱机制的权威文档）
│   ├── authoring/agent-brief.md  # 车站样式创作者任务契约
│   ├── ai-authoring.md / changelog.md / downplay.md / leveled-chains.md
├── diy-tag-style/          # 标签样式专科（自述"机制与车站样式同构"，只记差异）
│   ├── README.md           #   可行性分析与设计（单管线/defer-none 语义/ColorRef）
│   └── authoring/agent-brief.md
├── diy-custom-tool/        # 自定义工具专科（宿主主动驱动，与样式的被动认领本质不同）
│   ├── README.md           #   总设计（批次记录/拍板结论以它为准；§12 视图状态 apis）
│   ├── authoring/agent-brief.md  # 工具创作者任务契约（五类能力契约）
│   └── demo-visual-inspection.md # DIY 资源 demo 工作台方案（三类 lab 共用）
└── diy-style-params/       # 声明式参数机制（staStyle/tagStyle 共用，customTool 复用 schema）
    └── README.md
```

阅读路径：**创作者**走 `diy/authoring-common.md` → 对应专科 `authoring/agent-brief.md` → lab 验证闭环；**实现新扩展类型**走 `diy-sta-style/README + sandbox.md`（先例）→ `diy-style-params` → 对照 diy-custom-tool 的"被动扩展 vs 宿主驱动扩展"差异。各 lab 章节下文标注的"先读 agent-brief"不变，brief 头部已接回公共契约。

## 车站样式 lab（staStyleLab/）

仓库根 `staStyleLab/`（styles/*.json，每文件一个完整条目：code + name/description + 可选元数据，与 StaStyleResource 同构）是样式创作工作区（设计见 `aarc-core/docs/diy-sta-style/ai-authoring.md`）。**创作或修改车站样式脚本前，先读 `aarc-core/docs/diy-sta-style/authoring/agent-brief.md`**（任务契约、API 速查、常见坑）。

如果需要了解更多细节，可参考以下文件：

- aarc-core/docs/diy-sta-style/README.md——渲染机制与样式链设计
- aarc-core/docs/diy-sta-style/sandbox.md——沙箱实现细节
- aarc-core/src/models/cvs/staStyle/types.ts——输入数据结构与字段语义的单一事实来源

对目录内全部样式跑全场景录制/校验：

```bash
pnpm --filter aarc-core lab:sta-style       # headless 校验（真实 prelude/epilogue + 真实校验器）
pnpm --filter aarc-core lab:sta-style:png   # 同上，另出画廊 PNG 到 staStyleLab/gallery/（已 gitignore）
```

lab 由 `STASTYLE_LAB_DIR` 环境变量驱动，未设置时自动 skip（不进常规测试运行）。node 端无 `OffscreenCanvas`，lab 驱动已垫 `@napi-rs/canvas` 实现并注册 CJK 字体——样式脚本内可自建测量画布用 `measureText`（生产沙箱 worker 本就有此全局）。

人类侧目检用画廊页：`pnpm --filter aarc-web dev` 后访问 `http://127.0.0.1:5173/#/StaStyleLab`（仅 dev 注册路由，hash 路由）；保存样式文件自动整页刷新。画廊页可切换"资源头像 / 原子样例 / 实战存档"三种模式（一次只展示一个样式，模式与选中样式持久化于 localStorage）；声明了 params 的样式在左侧栏显示参数调整面板（复用编辑器共享表单、显示声明默认值，调整值按样式文件持久化于 localStorage 仅供本页预览，改动防抖重渲染当前模式——实战模式经 config/控制点同一决议路径生效）；资源头像模式用固定内置预览存档 `aarc-core/src/models/cvs/staStyle/avatarPreview.save.json` 渲染正方形缩略图（与编辑器"车站样式"编辑弹窗预览、上传缩略图、lab `@avatar.png` 同一场景）；实战模式与 lab 共用数据源 `staStyleLab/preview.save.json`（已 gitignore；**勿过大**——用于关注局部效果，每个样式都要整帧渲染一遍），**未放置该文件时画廊页不显示"实战存档"按钮**（持久化选择回退原子样例）。放置该文件后：画廊页实战模式整帧渲染真实存档，`lab:sta-style:png` 额外产出 `gallery/<name>@real.png`（agent 可读的实战效果图）。

## 文字标签样式 lab（tagStyleLab/）

仓库根 `tagStyleLab/`（styles/*.json，每文件一个完整条目：code + name/description + 可选元数据，与 TagStyleResource 同构）是文字标签样式创作工作区，机制与车站样式 lab 同构。**创作或修改标签样式脚本前，先读 `aarc-core/docs/diy-tag-style/authoring/agent-brief.md`**（任务契约、API 速查、常见坑）。

对目录内全部样式跑全场景录制/校验：

```bash
pnpm --filter aarc-core lab:tag-style       # headless 校验（真实 prelude/epilogue + 真实校验器）
pnpm --filter aarc-core lab:tag-style:png   # 同上，另出画廊 PNG 到 tagStyleLab/gallery/（已 gitignore）
```

lab 由 `TAGSTYLE_LAB_DIR` 环境变量驱动，未设置时自动 skip（不进常规测试运行）。node 端无 `OffscreenCanvas`，lab 驱动已垫 `@napi-rs/canvas` 实现并注册 CJK 字体——样式脚本内可自建测量画布用 `measureText`（生产沙箱 worker 本就有此全局）。

人类侧目检用画廊页：`pnpm --filter aarc-web dev` 后访问 `http://127.0.0.1:5173/#/TagStyleLab`（仅 dev 注册路由，hash 路由）；保存样式文件自动整页刷新。画廊页可切换"资源头像 / 原子样例 / 实战存档"三种模式（一次只展示一个样式，模式与选中样式持久化于 localStorage）；声明了 params 的样式在左侧栏显示参数调整面板（复用编辑器共享表单、显示声明默认值，调整值按样式文件持久化于 localStorage 仅供本页预览，改动防抖重渲染当前模式——实战模式经 config/标签 tagStyleParams 同一决议路径生效）；资源头像模式用固定合成样例场景（单条 forLine 线路标签：text 1号线 / textS Line 1 / forId 1，居中于正方形画面）渲染正方形缩略图（与编辑器"文字标签样式"编辑弹窗预览、上传缩略图、lab `@avatar.png` 同一场景）；实战模式与 lab 共用数据源 `tagStyleLab/preview.save.json`（已 gitignore；**勿过大**），**未放置该文件时画廊页不显示"实战存档"按钮**（持久化选择回退原子样例）。放置该文件后：画廊页实战模式整帧渲染真实存档，`lab:tag-style:png` 额外产出 `gallery/<name>@real.png`。

## 自定义工具 lab（customToolLab/）

仓库根 `customToolLab/`（tools/*.json，上传格式 JSON 包装 `[{ name, code, ...元数据 }]` 或裸 `{ code }`）是自定义工具创作工作区。**创作或修改工具脚本前，先读 `aarc-core/docs/diy-custom-tool/authoring/agent-brief.md`**（任务契约、API 速查、常见坑）。

对目录内全部工具跑五项行为 headless 验证（主画布锚点回放 / activeOverlay 实时通路 / 文件产出 / saveOps 真实应用+diff / 选中态与视口 apis（toolHost.select/focusView 真实应用），真实 prelude/epilogue + 真实 runAction 通路）：

```bash
pnpm --filter aarc-core lab:custom-tool       # headless 校验
pnpm --filter aarc-core lab:custom-tool:png   # 同上，另出画廊 PNG 与文件落盘到 customToolLab/gallery/（已 gitignore）
```

lab 由 `CUSTOMTOOL_LAB_DIR` 环境变量驱动，未设置时自动 skip。内置原子样例存档（两线四点一标签）；放 `customToolLab/preview.save.json`（已 gitignore，勿过大）追加实战存档用例。人类目检用 demo 工作台（见下节），画廊页不做。

## 性能分析 lab（perfLab/）

仓库根 `perfLab/` 是 headless 渲染耗时剖析工作区：把 `saves/*.json`（每个文件一个完整存档）整帧跑过 `mainCvsDispatcher`，命令行输出各渲染步骤（地形/线路/点/集群/站名/标签）的 冷首帧/avg/min/max。**用法与各场景（全量/视口放大/编辑后重渲染/冷启动/多次取样）的详细说明见 `perfLab/README.md`（权威文档）**，摘要：

```bash
pnpm --filter aarc-core lab:perf       # 全量稳态（默认）
PERF_LAB_VIEWPORT=0.4,0.4,0.6,0.6 pnpm --filter aarc-core lab:perf   # 放大到该视口（占全图比例）
PERF_LAB_MUTATE=1 pnpm --filter aarc-core lab:perf                   # 每次运行前 bust 缓存（编辑后重渲染）
pnpm --filter aarc-core lab:perf:edit                                # 真实拖动全程（编辑管线 headless 驱动，见下）
pnpm --filter aarc-core lab:perf:png   # 另把末帧落到 perfLab/gallery/（已 gitignore）自证渲染未跑偏
```

`lab:perf:edit` 驱动**真实编辑管线**（fake div 事件表触发 envStore 注册的 mousedown/move/mouseup 监听）：move 段（原位 pos+snap+多选同步）→ 每 move 后 active 画布（生产语义：拖动中实时反馈走 active 层）→ up 段（tryMergePt/updateClusters/draggingCommit + 非 suppress 主渲染）→ undoPush 参考行（渲染 tic 外的帧成本，AurPatchStore 整档 diff）。另有"延长线路"场景（runExtendCase）：点线路端点延长按钮 → insertNewPtToLine 插点 → 拖动新点 → up，与 move 场景共用装配，输出含 up 帧分步对比（曾复现"延长明显慢于移动"：插点致 ptBelongLineDict 整表重建、owner memo 全局失配 + 关门帧逐点 O(全组数) 签名——均已修，见 saveStore 的字典复用与 lineGroupsOwnerSig）。它消灭了"模拟编辑（原地改 pos）≠ 真实编辑"的口径差——2026-11 帧门排查中该口径差曾造成 3 轮浏览器往返。环境变量：`PERF_LAB_EDIT_DRAGS/WARMUP`（默认 5/1）、`PERF_LAB_VIEWPORT/FRAME/DPR`。

lab 由 `PERF_LAB_DIR` 环境变量驱动，未设置时自动 skip。驱动 `aarc-core/src/tests/lab/perfLabDriver.ts`：node + `@napi-rs/canvas` 画布，ctx 注入 + `suppressRenderedCallback`（与导出预热同法的"弃用画布"路径，绕过 DOM/undo/协作），计时经 `timeSpanClock` 的模块级 recorder（`setTimeSpanRecorder`）结构化收集。视口场景按 `useCvs.getCtx` 同款公式构造 block/画布（画布像素恒定，线路省略与集群剔除真实生效），并给 `cvsFrameStore` 注入假 div 桩使简化/fob 阈值拿到真实缩放值。注意口径：不加载图标/沙箱样式/自定义工具（node 无 fetch/Image 环境），相关开销不进报告；block 无 bleed；输出走 `process.stdout`（vitest `silent:'passed-only'` 会吞通过用例的 console.log）。要细化某 worker 内部的开销点，在其 renderAll 里加同约定 tic/toc（`useTimeSpanClock`，recorder 为模块级，记录自然进同一张聚合表）。

## DIY 资源 demo 工作台（三类 lab 共用）

三个 lab 工作区的资源经统一同步脚本 `aarc-web/scripts/sync-demo-lab-resources.mjs` 注入 aarc-web 内置 demo 存档（体验环境）的 dataSource（devSave 的 `demo-*` 条目），在**真实编辑器**里目检/试用——`pnpm --filter aarc-web dev`（或 build）前自动同步（predev/prebuild 挂接）。生成物在 `aarc-web/public/demoDataSource/`（已 gitignore），源文件永远只在各 lab 目录：

- 往 demo 上架资源：把条目文件放进对应 lab 目录（staStyleLab/styles、tagStyleLab/styles、customToolLab/tools）即可，删文件即下架；
- demo 环境禁保存：样式参数覆盖/工具参数值的改动仅内存态生效，刷新回默认；
- 演示载体：车站样式 `demo-菱形车站`（默认应用 staStyleChain）、标签样式 `demo-描边标签`（默认应用 tagStyleChain，Editor.vue demo 分支按名查找）、工具无需配置（工具箱自动出现）；
- 普通用户在自己的存档内使用：各 Config 面板的"从收藏添加"或 dataSource 引入（无需 demo）。

方案与实施记录见 `aarc-core/docs/diy-custom-tool/demo-visual-inspection.md`。

## 当用户要求“从 upstream 同步”

如果用户要求“从 upstream 同步”：
- 检查当前是否在非 master 分支
- 检查当前是否有名为 upstream 的 git 远程，如果没有则创建它：https://gitee.com/au114514/aarc
- 检查当前是否有名为 up-master 的 git 分支，如果没有则创建它，跟踪 upstream 的 master 分支
- 对 up-master 运行一次 pull
- 把 up-master 分支 merge 到当前分支
- 如果出现意外情况，例如当前 origin 和 upstream 的 url 一样，或者当前在 master 分支，则不做任何操作，除非用户进一步指示
- 如果遇到冲突，手动解决（关于逻辑的冲突尽量 upstream 优先、关于样式冲突的尽量本地优先）并告知用户有哪些改动丢失，询问需不需要补回来
- 如果没有冲突，则合并完成后 push 当前分支
- push 完分支后，进入 aarc-web 目录，运行 `pnpm build`

## 子代理

仅在“了解情况编写文档”时才可以使用子代理功能

实现代码时禁止使用