# StaStyle 变为资源（样式脚本上传为 UserFile 并作 dataSource 引入）需求分析

> 状态：**已全部实施**（2026-10-19）。下文保留原分析；实施回写：
>
> - 上传注入口复用 `lineStyleResourceOps.ts` 的模块级注入（`UserFileResourceUploader`
>   的 `type` 联合加 `'staStyle'`，web 侧 `App.vue` 按 type 映射 `UserFileType`）；
>   上传逻辑在 `staStyleResourceOps.ts`（预览失败即脚本不可用，中止上传并报错）。
> - 头像：`staStyle/avatar.ts` 的 `renderStaStyleAvatarBlob`（2026-10-25 起取代
>   preview.ts 的固定样例预览）：固定内置预览存档 `avatarPreview.save.json` 整帧渲染为
>   正方形头像（固定参数保 md5 稳定），编辑弹窗预览/上传缩略图/画廊页"资源头像"模式/
>   lab `@avatar.png` 共用同一场景与回放路径；一次性录制入口
>   `recordStaStyleSamples` 加在 `sandboxHost.ts`（不进缓存/注册表，用完 terminate）。
> - 加载器：`models/stores/staStyleStore.ts`（代码快照比对增量重载、逐条失败隔离、
>   `statuses` 供 UI 展示）；挂进 `loadSaveIntoEditor`（数据源自动更新后）、
>   `reloadSaveFromSnapshot` 与 `relaunchDerivedStores`（远程 op/undo 路径）；
>   `disposeEditor` 调 `disposeAll`。
> - UI：`StaStylesConfig.vue` 栏目（选用下拉/新建/编辑代码/收藏取用/上传/状态与
>   错误展示）；`DataSourcesConfig.vue` 类型下拉加 staStyles + "从收藏添加车站样式"
>   入口（默认不开自动更新，弹窗附"脚本将在沙箱中运行"提示）。
> - 测试：`staStyleStore.test.ts` 6 例（注册/失败隔离/增量重载/移除注销）、
>   `sandboxStaStyle.test.ts` +`recordStaStyleSamples` 3 例、`dataSourceOps.test.ts`
>   +staStyles 合并 1 例；core 全量 1193 例绿，core/web type-check 通过。
> - 后端：`UserFileType.StaStyle = 3`、`SaveDiffService` KeyedArray 加 `staStyles`；
>   ts 客户端已重新生成。
> - 协作：`collabStore.scanCollabIdSeed` 与 `opSummary` 已纳入 `staStyles`。
>
> 前置文档：`aarc-core/docs/diy-sta-style/README.md`（沙箱样式宿主；开放问题 7.4 随本实施
> 拍板为"样式随存档参与协作"）、`aarc-core/docs/resources/LineStyle变为资源.md`
> （资源化链路先例）、`aarc-core/docs/resources/数据源.md`（dataSource 机制）。

## 目标

把自定义车站样式脚本（diy-sta-style/sandbox.md 的沙箱样式，原第 5 节）变成一种资源类型，
体验与已有的 icon / lineStyle 保持一致：

1. 用户把本地编写的样式脚本上传为 UserFile（新类型 `StaStyle`），自动生成预览缩略图。
2. 该 UserFile 可收藏；其他存档可经收藏夹"取用"或作为 `dataSources`
   （type: `staStyles`）引入，实现跨存档/跨用户的样式共享。
3. 引入存档后的样式出现在样式管理界面中，可被 `config.staStyleChain` 选用，
   加载失败/运行错误在界面可见（顺带补上 diy-sta-style/sandbox.md Batch C 遗留的
   "错误提示展示"）。

## 两种先例形态的差异（选型的出发点）

icon 与 lineStyle 是**两种**资源形态，staStyle 需要对齐其中之一：

| | icon（textTagIcons） | lineStyle |
|---|---|---|
| 存档内形态 | URL 引用 `{name, url}`，运行时 fetch | 完整嵌入存档 JSON |
| 进入存档方式 | 收藏夹"取用"逐条添加 | dataSource 合并（数组按 name 去重） |
| 缩略图 | 用户上传的原图 | 程序渲染生成（固定参数保 md5 稳定） |
| 内容性质 | 惰性图片 | 惰性数据 |

staStyle 与两者都不同：内容是**可执行代码**。这带来一个先例都没有的问题——
dataSource `autoUpdate` 语义是"打开存档即拉取"，对 staStyle 即"打开存档即执行
第三方 JS"（见"风险与注意点"）。

## 设计决策（分析结论，实施前需确认）

### 1. 存档内形态：嵌入 code（推荐，对齐 lineStyle）

`save.staStyles: [{ id, name, code }]`，代码全文随存档保存。理由：

- **顺带解决 diy-sta-style 开放问题 7.4（协作一致性）**：代码随存档 diff 同步，
  协作者各自在本地沙箱运行同一脚本，渲染一致。原文档"样式不参与协作"的暂定
  建议随之作废，实施时需回写该文档。
- 代价：存档变大（脚本通常几 KB~几十 KB，可接受）；`SaveDiffService.cs` 的
  KeyedArray 配置需加入 `staStyles`；`saveNormalize` 补默认空数组。
- URL 引用方案（对齐 icon）保存档小，但离线/链接失效即破、协作方可能拉到不同
  版本，不推荐。

### 2. 资源文件格式：JSON 包装（推荐）

上传内容为 `[{ name, code }]` 单元素 JSON 数组（与 lineStyle 的
`JSON.stringify([style])` 同构）；条目还可携带可选元数据字段
`copyrightOwner`（版权所有者）/`license`（许可证表达式）/`caveats`（注意
事项）/`summary`（简短描述）/`description`（完整描述），随条目透传：

- 后端 `UserFileRepo.extAllowed` 已接受 `.json`，**存储路径零改动**，只需
  `UserFileType` 枚举加 `StaStyle = 3`；
- `fetchDataSource`/`mergeDataSourceItems` 的"JSON 数组合并"机制原样复用；
- 作者仍写裸 `.js`：上传入口接受 `.js` 文件选择（或粘贴代码），由前端包装成
  JSON。裸 `.js` 直传方案需后端放行扩展名 + fetch 增加非 JSON 分支，收益不抵
  改动。

### 3. id 体系：对齐既有资源模型——存档分配身份，脚本自报 id 降级为元数据

其他资源类型（lineStyles/textTagIcons/patterns）**没有 id 冲突问题**，因为
它们的身份模型是：资源内容无权威 id，合并进存档时由 `getNewId()` 分配存档本地
数字 id（`dataSourceOps.ts:105`），去重键是 `name`，覆盖同名时保留原 id 以使
存档内引用（lineStyleId、TextTag.icon 等）不失效。

staStyle 的冲突来自脚本经 `register('staStyle', {id})` **自报身份**且
`config.staStyleChain`（原 `config.staStyle`）直接引用该字符串。对齐既有模型后冲突从设计上消失：

- `save.staStyles` 条目用存档本地数字 id，合并按 `name` 去重、覆盖保 id——
  完全复用 `mergeDataSourceItems` 现有语义；
- 注册表 key 不用脚本自报 id，改用派生 key（如 `res:{条目id}`），
  `config.staStyleChain` 存派生 key；
- 脚本自报的 `id`/`displayName` 降级为元数据（displayName 作展示名兜底）；
- 代价：`createSandboxedStaStyle` 的注册 key 改由调用方指定（握手仍读脚本
  id/displayName 用于展示与校验）。

### 4. 样式管理 UI 归属：core 侧新栏目

对齐"LineStyle 配置在 core、上传/收藏执行在 web"的既有拆分：

- core 新增"车站样式"配置栏目：列出 `save.staStyles` 条目（name + 状态 +
  `SandboxedStaStyle.errorMessage` 展示）、样式链选用列表、
  "从收藏选择车站样式"按钮、"上传为资源"入口。
- web 侧只需在 `initCoreHostServices` 与收藏夹的 `fileType` 映射中各加一条
  （`'staStyle' → UserFileType.StaStyle`），上传复用 `uploadUserFileGuarded`
  覆盖预检弹窗，无新组件。

## 现状盘点（可复用的零件）

### 沙箱样式宿主（diy-sta-style/sandbox.md Batch C 已落地）

- `createSandboxedStaStyle(code)`（`sandboxHost.ts:331`）：建会话 →
  `styleMeta` 握手拿 id/displayName → `registerStaStyle` 注册。握手失败 reject，
  运行期错误 `fail()` 永久降级 default 并记录 `errorMessage`。
- `registry.ts` 已有 `registerStaStyle`/`unregisterStaStyle`/`listStaStyles`，
  未知 id 自动回退 default——存档卸载时的清理路径现成。
- `config.staStyleChain: string[]` 存档级接线已完成（样式链，README 4.4；
  原 `config.staStyle` 单样式字段已移除），workers 经 `getActiveStaStyle()`
  取用；样式选择 UI 缺失（本需求补齐）。

### UserFile / 收藏 / 数据源链路（LineStyle 资源化已打通，类型无关部分全复用）

- 上传注入口：`initUserFileUploader`（`lineStyleResourceOps.ts`），宿主经
  `CoreHostServices.userFileResourceUploader` 注入；`uploadUserFileGuarded`
  （web）的同名覆盖 preflight + 确认弹窗与资源类型无关。
- 收藏取用：`userFileFavoriteStore.openFavoritesSidebar(intent)` 一次性回调 +
  `fileType` 过滤；`notifyFileSelected(file, contentUrl)` 传出 uniqueName
  固定链接。
- 数据源：`DataSource.type` 联合类型加 `'staStyles'` 后，`mergeDataSourceItems`
  增加合并目标 `save.staStyles`（按 name 去重、`overwriteSameName` 保留原 id、
  32 条上限、64KB 响应上限——脚本超限可仿 colorSets 给本类型单独放宽）；
  `loadSaveIntoEditor` 的自动更新、URL 查重、访问屏蔽
  （`resourceAccessStore.dataSourcesAccessNotice`）全部类型无关。
- 后端：`UserFileType` 加枚举值；`FindExisting`/uniqueName 固定链接/覆盖上传
  均为类型无关实现，无需改。**改完需跑 `gen-ts-client` 重新生成 ts 客户端。**

### 预览缩略图（唯一需要新写的"重"零件）

lineStyle 预览是纯本地静态渲染；staStyle 预览必须跑沙箱：

- `renderStaStylePreviewBlob(code)`：起一次性沙箱会话（用完 terminate），
  用**固定的样例 StaPointInfo/StaClusterInfo + 固定 palette** 调
  `staStyleHost.drawPoints`/`drawClusters`，经现有回放器画到真实 canvas
  再 `toBlob` webp。
- 固定样例与固定色值对齐 lineStyle 预览的"固定参数保 md5 稳定"原则
  （否则同一脚本每次上传产出不同缩略图，产生垃圾文件）。
- 校验器（`validate.ts`）天然复用：预览过程即对脚本做一次完整校验，
  预览失败 = 脚本不可用，可在上传前就地报错。
- 成本：iframe 沙箱起停一次（秒级以内），仅发生在用户显式点"上传"时，可接受。

### 加载器（仿 iconStore.ensureAllLoaded 模式）

新增 `staStyleStore`（或并入现有合适 store）：

- `ensureAllLoaded()`：遍历 `save.staStyles` 逐条 `createSandboxedStaStyle`，
  单条失败仅该条 errored，不阻断其余；时序挂在 `loadSaveIntoEditor` 装配序列的
  "数据源自动更新之后"（与图标加载同位）。
- 存档卸载：逐条 `dispose()` + `unregisterStaStyle`。
- 数据源"加载/自动更新"合并进 `save.staStyles` 后触发增量加载（对齐
  `textTagIcons` 加载后调 `iconStore.ensureAllLoaded()` 的既有做法，
  见 `DataSourcesConfig.loadDataSource`）。

## 实现路线（对齐 LineStyle 的五步结构）

1. **后端**：`UserFileType.StaStyle = 3`；跑 `gen-ts-client`。
2. **core 存档模型**：`Save.staStyles` + normalize 默认值 + `SaveDiffService`
   KeyedArray 配置 + `DataSource.type` 联合加 `'staStyles'` + merge 目标。
3. **core 加载器**：`staStyleStore.ensureAllLoaded`/卸载清理，挂进
   `loadSaveIntoEditor` 装配序列。
4. **预览生成**：`renderStaStylePreviewBlob`（固定样例 + 一次性沙箱 + 回放 +
   toBlob）。
5. **UI**：core"车站样式"配置栏目（列表/选用/收藏取用/上传入口/错误展示）+
   `DataSourcesConfig` 类型下拉加项；web 侧 `fileType` 映射与上传器接线。

## 风险与注意点

- **信任边界（本需求特有）**：`autoUpdate` 开启的 staStyles 数据源 = 打开存档即
  执行第三方 JS；协作场景下代码经存档 diff 推给所有协作者。沙箱（iframe 隔离、
  `apis: []` 零注入、超时、校验器、errored 降级）是设计好的边界，风险可控，但
  建议第一版保守：staStyles 类型数据源**默认不开 autoUpdate**，UI 与文档明确
  "数据源脚本将在沙箱中执行"。
- **预览沙箱的确定性**：样例数据与 palette 必须全部固定，保证同脚本同 md5；
  服务端不清理失去引用的文件（`UserFileRepo.cs` 内有 TODO）。
- **id 冲突**：经决策 3 的派生 key 从设计上消除；仅剩 name 碰撞，走
  `mergeDataSourceItems` 既有的"覆盖保 id / 跳过"语义。注册侧仍需挡住
  派生 key 撞 `'default'`（条目 id 为数字，天然不撞，只需防御性断言）。
- **协作 diff**：`staStyles` 进 KeyedArray 后，脚本文本作为普通字符串字段参与
  diff，预期无碍（同 lineStyles）；但单条脚本的整段替换会产生较大 op，可接受。
- **签名缓存咬合**：样式切换/录制到达触发重录的机制（`recVersion` 指纹，
  `ensureClusterRecordings`）已就绪；资源化只是新增"样式从哪来"，不动渲染时序。
- **本需求不覆盖**：`meta()` 经 invoke 取值（workers 尚不消费 meta）、点级
  `ControlPoint.staStyle`（开放问题 7.1，二期）、StaCanvas 子集扩
  drawImage/渐变。

## 改动清单预估

| 文件 | 改动 |
|---|---|
| `AARC.WebApi/Models/DbModels/Enums/UserFileType.cs` | 加 `StaStyle = 3` |
| （gen-ts-client 产物） | 重新生成 ts 客户端 |
| `aarc-core/src/models/save.ts` | `Save.staStyles`、`StaStyleResource` 类型、`DataSource.type` 加 `'staStyles'` |
| `aarc-core/src/models/save/saveNormalize.ts` 等 | 默认值填充 |
| `AARC.WebApi/Services/Saves/SaveDiffService.cs` | KeyedArray 加 `staStyles` |
| `aarc-core/src/models/save/dataSourceOps.ts` | merge 目标加 `save.staStyles` |
| `aarc-core/src/models/stores/`（新建 staStyleStore） | ensureAllLoaded / 卸载清理 / 状态与 errorMessage 暴露 |
| `aarc-core/src/app/editorSession.ts` | 装配序列挂加载器 |
| `aarc-core/src/models/cvs/staStyle/`（新建 preview） | `renderStaStylePreviewBlob` |
| `aarc-core/src/models/save/`（新建 staStyleResourceOps） | `uploadStaStylesAsResource`（仿 lineStyleResourceOps） |
| `aarc-core/src/components/sidebars/configs/`（新建 StaStylesConfig.vue） | 样式管理栏目 |
| `aarc-core/src/components/sidebars/configs/DataSourcesConfig.vue` | 类型下拉加 staStyles + "从收藏选择车站样式"入口 |
| `aarc-web/src/App.vue` / `userFileUrl.ts` 等 | fileType 映射、上传器接线 |
| `aarc-core/docs/diy-sta-style/README.md` | 回写：开放问题 7.4 拍板为"样式随存档参与协作"；Batch C 遗留 UI 项关闭 |
