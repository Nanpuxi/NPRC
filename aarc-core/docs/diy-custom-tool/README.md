# 自定义工具（custom tool）：设计方案

> 状态：**批次 A 已落地**（2026-11-16）：数据模型（`save.customTools`/`CustomToolResource`/
> dataSource `'customTools'` 合并）、后端（`UserFileType.CustomTool = 5`、
> `SaveDiffService` KeyedArray、gen-ts-client）、协作（scanCollabIdSeed/opSummary）、
> 加载器（`models/customTool/` registry + 最小 sandboxHost 握手、
> `customToolStore.ensureAllLoaded`，挂 loadSaveIntoEditor/reloadSaveFromSnapshot/
> relaunchDerivedStores/disposeEditor）、单测 6 例全绿、双端 type-check 与
> dotnet build 通过。批次 A 偏差：saveNormalize 未做默认填充（对齐 staStyles 先例——
> 可选字段不 fillDefault，消费端一律 `?? []`）；DataSourcesConfig 类型标签随
> DataSource 联合类型扩展一并补齐（type-check 强制）；AARC.Diff.Test 专项用例
> 留批次 E（staStyles 先例同样无专项用例，通用 keyed 数组机制已覆盖）。
> **批次 B 已落地**（2026-11-17）：`recordCanvas/toolUi.ts`（param/action/list 三类
> 声明校验 + `normalizeToolValues` 归一化）、`models/customTool/` 全模块
> （types/epoch/collect 含派生切片/sandboxHost 全量协议/validate/applySaveOps）、
> customToolStore 运行态（values/files/runAction 唯一入口）、renderMainCvs 与
> 装载路径的 epoch 接线。批次 B 偏差：canDraw/canAction 改由 toolMeta 握手探测
> （脚本方法存在性，比文档"能力面"表述更直接）；draw 返回结构非法路径经真实
> prelude 不可达（录制由宿主 recorder 构造），errored 用 invoke 失败用例覆盖；
> `resolveFormalPts` 未导出，formalLines 切片用 `getLinesFormalPts ?? formalize()`
> 等价实现；clusterCvsWorker.getClustersRenderingData 增加 skipViewFilter 参数
> （工具快照要全量团数据）。单测 +44 例（toolUi 14 / ops 12 / sandbox 10 /
> store 8），全量 1606 绿，双端 type-check 通过。
> **批次 C 已落地**（2026-11-17）：`customTool/render.ts`（renderCustomToolsAt
> 锚点回放 + listDrawableSandboxedTools）、renderMainCvs 全 9 锚点接线
> （afterBg 插在水印 under 前；afterLines/afterPoints/afterClusters 在两个
> clusterZOrder 分支内各自就位——afterPoints 语义为"点 pass 之后"，over 模式下
> 位于团块之前）、prepareCustomToolsForExport（仿 staStyle 弃帧预热 + 排空），
> SVG/PNG 导出路径挂接。锚点回放测试 3 例（锚点过滤/miss 不画/隔离包裹/注册序）。
> 全量 1609 绿，双端 type-check 通过。
> **批次 D 部分落地**（2026-11-18，Toolbox 部分）：按需求修订——不另设设置栏目，
> 每个已加载工具在工具箱（ToolBox.vue）尾部占一个 ConfigSection 折叠区域：
> `customTools/CustomToolsInToolbox.vue`（容器，按 store.statuses 渲染）+
> `CustomToolSection.vue`（标题=展示名+状态徽标；表单/文件列表/错误展示）+
> `ToolUiForm.vue`（param/list/action 三类控件，结构化列表含添加/删除/上移/下移）。
> `StyleParamControl.vue` 从 StyleParamsForm 抽取（五型控件单控件化，两处共用），
> StyleParamsForm 重构使用之（set/unset 语义不变）。操作值改动即触发非编辑重绘
> （绘制工具重录）；action 经 runAction 唯一入口，结果 pop 反馈。
> 全量 1609 绿，双端 type-check 通过。
> **批次 D 剩余已落地**（2026-11-18，随拍板改型一并交付）：工具管理入口
> （工具箱尾部"管理自定义工具"按钮 + `customTools/CustomToolsManage.vue` 弹窗：
> 从收藏添加/上传为资源/启用禁用/删除引用，主路径不再有本地新建/编辑）与
> DataSourcesConfig 收藏入口（`pickFromFavorites('customTool')` 按钮 +
> `'customTools'` 类型下拉 + 沙箱提示）。
> **追加需求已实施**（2026-11-18）：沙箱感知编辑器选择态（§11）——选中态走
> activeCvs 实时通路（新锚点 `activeOverlay`，liveSelection 进 frame 与实时签名，
> 绕开 epoch 缓存），站点列表为宿主派生切片 `staLists`（与 sliceEditor 显示
> 信息一致，CellInfo/站点行共享实现已上移至 models 侧）。+8 单测，
> 全量 1617 绿，双端 type-check 通过。实施偏差见 §11 实施记录。
> **批次 E 已落地**（2026-11-18）：`AARC.Diff.Test` 专项 3 例（改码/增删/换序，
> dotnet@10 绿）；作者契约 `docs/diy-custom-tool/authoring/agent-brief.md`（能力
> 四件套/ui 声明/saveOps 白名单/needs 切片含 staLists/双通路绘制契约/activeOverlay
> 与 frame.selection/纯函数纪律）；§8 开放问题全部拍板完毕、本文档回写。
> **拍板改型已落地**（2026-11-18，硬切断）：工具本体出 save——`save.customTools`
> 从"内嵌 code"改为 **icon 式引用 `{id, name, url}`**（`CustomToolResource` 改型），
> 打开存档时按 url 动态拉取工具 JSON（`[{name, code, ...}]` 包装解包 → 沙箱），
> 拉取超时 15s/HTTP 错误/体积超 256KB 按条隔离 errored（加载中与失败态显示在
> 工具箱区域标题，同 icon 的加载语义）；无存量迁移（本功能未上线），改型前条目
> 形态不再兼容。**UI 参数值随存档持久化**：`config.customToolParams`（注册表
> key → ToolValues，对齐 staStyleParams 先例；Record 走默认对象 diff，
> SaveDiffService 无需新增注册）。管理入口不再有本地新建/编辑——主路径为
> "从收藏添加"（icon 式写引用）与"上传为资源"（工具 JSON 文件 + 自选方形头像）。
> 协作/存档 diff 不再传输可执行代码（安全面收窄到账户 UserFile/固定链接）。
> 全量 1625 绿，双端 type-check 通过。
> **lab 已交付**（2026-11-19）：headless 校验驱动 `customToolLab/`（机制与
> staStyleLab/tagStyleLab 同构，CUSTOMTOOL_LAB_DIR 驱动）——四能力全通路
> headless 验证（主画布锚点回放 / activeOverlay 实时通路含 frame.selection 注入 /
> emitFile+返回 files 双通道文件校验 / saveOps 真实应用 + diff 与 id 稳定性校验），
> `:png` 出画廊图与文件落盘。落地时修复一个真 bug：`buildSandboxToolCode` 原将
> epilogue 拼在用户脚本之后，脚本按契约以 `await new Promise(()=>{})` 挂起会使
> epilogue 永远执行不到（生产 iframe 沙箱同样挂法）——改为 prelude→epilogue→
> 用户脚本顺序，宿主入口对 `__customTool` 惰性取用（未注册在首次 invoke 时报错）。
> 另修样例踩出的契约坑：空 saveOps 数组被宿主拒绝，脚本应"无改动即不返回
> saveOps 键"（已写进 authoring/agent-brief.md 常见坑）。画廊页（人类目检）未做，
> 由 **demo 工作台**替代（2026-11-19，方案与实施记录见 demo-visual-inspection.md）：
> customToolLab 工具经统一同步脚本（aarc-web/scripts/sync-demo-lab-resources.mjs，
> predev/prebuild 挂接）注入 demo 体验环境的 dataSource，在真实编辑器内目检；
> staStyle/tagStyle 两 lab 同机制覆盖（demo-菱形车站迁入 staStyleLab、
> 新增 demo-描边标签演示载体）。
> **§12 已实施**（2026-11-19）：工具经 `toolHost.select`/`toolHost.focusView`
> 两个受控 api 驱动选中态与视口（apis 注入通道，与 emitFile 同构；视图状态
> 不进 save/undo/协作，故不走 saveOps）。宿主应用对齐站点搜索/线路聚焦先例
> （clear+applyGroups 协作锁正确姿势、focusViewToPos 视口居中）；lab 驱动
> 接真实实现，示例工具加"定位并选中"action，+N 单测。详见 §12。
> **渲染活锁已修复**（2026-11-19，demo 环境实测）：`renderMainCvs` 原无条件
> 递增 toolDataEpoch，有主画布绘图工具时形成"录制到达→suppress 重绘→缓存
> 失效→重录"的每帧沙箱往返活锁——改为仅非 suppress（数据提交）渲染 bump；
> undo/redo/stash.thaw 的代际推进改由 relaunchDerivedStores 显式承担。
> 另修生产仅现的 values 响应式 Proxy 入沙箱（postMessage 结构化克隆失败）——
> action/draw 两通路 invoke 前 plainJson 摊平，+1 回归单测。
> 目标读者：后续实现该功能的开发者。
>
> 前置阅读：
> - [../diy/README.md](../diy/README.md)——四类扩展的公共机制总览（沙箱信任边界/recordCanvas/参数/资源通道/lab 与 demo 工作台的权威指向）；
> - [../diy-sta-style/README.md](../diy-sta-style/README.md) + [../diy-sta-style/sandbox.md](../diy-sta-style/sandbox.md)——沙箱样式总设计与 `@aurouscia/sandbox-runner` 集成（本文大量复用其结论与代码，不再重复论证）；
> - [../diy-style-params/README.md](../diy-style-params/README.md)——声明式参数机制（`recordCanvas/params.ts`）；
> - [../resources/StaStyle变为资源.md](../resources/StaStyle变为资源.md)——用户脚本资源化的完整先例（存档内嵌 code + UserFile + dataSource 三层通道）。

## 1. 需求与目标

允许用户用 JS 脚本（在沙箱中运行）扩展编辑器功能，即"自定义工具"。一个工具脚本可提供四类能力：

| # | 能力 | 必需性 | 说明 |
|---|------|--------|------|
| 1 | **操作 UI 声明** | **必须** | 脚本动态声明自己的操作界面（输入框、勾选框、取色器、下拉、文本框、**结构化列表**、按钮等），宿主据此生成表单；用户操作经宿主回传给脚本 |
| 2 | **绘图输出** | 可选 | 脚本在宿主渲染钩子上输出绘制指令（复用 recordCanvas 录制/回放），每次主画布渲染时绘制；**插入层级由脚本自己声明**（从宿主提供的锚点枚举中选择） |
| 3 | **文件生成** | 可选 | 脚本生成文件（图片 dataURL 或文本），宿主列出文件清单，供用户预览与下载 |
| 4 | **save 修改回传** | 可选 | 脚本产出对 save 的修改（结构化操作集），宿主校验后应用，以脚本的操作结果替换已有数据；**必须走正确的缓存失效与 undo/协作通路** |

宿主向沙盒提供工具所需的数据——**save 直出切片 + 宿主派生数据切片**（团轮廓、formalizedLine 等脚本无法自行重算的动态数据，见 §4.3）的纯数据快照。脚本在 iframe 沙箱中运行，信任边界与 staStyle 完全一致（iframe 隔离、`apis` 受控注入、调用超时、返回校验、errored 降级）。

**非目标（v1 不做）**：工具间通信/编排；绘图指令的 ColorRef 逐帧解析（v1 工具拿到的是纯字符串颜色）；save 增删类操作（v1 只支持按 id 的字段更新，见 §5.3）。工具的 lab 创作工作区已交付 headless 校验驱动（`customToolLab/`，见开头状态块）；人类目检由 demo 工作台承担（见开头状态块，方案 `demo-visual-inspection.md`），画廊页不做。

## 2. 现状关键事实（设计的出发点，调研结论）

### 2.1 沙箱与录制机制全部可复用

- **常驻会话**：`@aurouscia/sandbox-runner` 的 `createSandboxSession(code, { apis, callTimeoutMs, onError })` 已是常驻会话模型（staStyle 在用）。宿主→沙箱方向用 `session.invoke(path, ...args)`；沙箱→宿主方向用 `apis` 注入函数（staStyle 的 `apis: []` 零注入，本功能需要少量注入，见 §5.2）。
- **prelude/epilogue 拼接**：`buildSandboxStyleCode(userCode)` 模式（`staStyle/sandboxHost.ts:239-241`）——prelude 提供假 ctx 实现，epilogue 注册宿主批量入口。自定义工具照搬，新拼一个 `buildSandboxToolCode`。
- **recordCanvas 领域无关层**（`src/models/cvs/recordCanvas/`）：`RecCanvas`（受限 canvas 2D 子集）、`RecCanvasRecorder`、`replayRecInstructions`（指令→CvsContext 同步回放，save/restore 包裹）、`validateRecInstructions`（操作白名单+参数有限性+条数上限 10000+dataURL ≤256KB）——**绘图画指令格式与校验器零新写**。工具的 TPaint v1 用 `string`，resolver 为恒等函数。
- **声明式参数 schema**：`recordCanvas/params.ts` 的 `StyleParamDecl`（number/boolean/color/enum/string + `validateStyleParamDecls` 逐项降级校验 + 上限 64 条）可直接作为操作 UI 中"输入框/勾选框"等控件的声明格式。
- **声明式表单组件**：`components/sidebars/configs/shared/StyleParamsForm.vue`——按声明生成五型控件、纯受控（props `decls/values/fallbacks`，emits `set/unset`），是"共享表单"的现成实现。
- **信任边界先例**：握手（styleMeta→toolMeta）、单单元容错（`$unitError`）、结构非法致命、errored 永久降级（`fail()` + `errorMessage` 供 UI 展示），全套照搬。

### 2.2 渲染管线：插入层级 = 锚点枚举 + pass 块

`renderMainCvs`（`dispatchers/mainCvsDispatcher.ts:108-194`）是**完全同步**的单 ctx 顺序绘制，`clusterZOrder: 'under'`（`:143-169`）已示范了"层"的表达机制：把一段绘制包成闭包，按脚本声明的枚举决定闭包在总序列中的调用点——**不是离屏合成/z-buffer，只是调度顺序分支**。自定义工具图层照抄此模式即可，天然兼容导出（导出复用同一 `renderMainCvs`，独立 ctx + `exporting` 分支）。

现有 pass 边界（非导出、over 模式的常规顺序）：

```
水印(under) → 地形(地毯/平滑×2/本体) → sunken标签 → [团+链接交错块+top] → 线路
→ 点 → 站名 → notSunken标签 → 广告 → 网格(over,导出) → 水印(cover)
```

据此定义锚点枚举（§4.2）。坐标一律逻辑坐标（脚本输出逻辑坐标，回放经 `CvsContext` 自动适配编辑器视口块与导出恒等块；全帧覆盖用 `0,0 → saveStore.cvsWidth/cvsHeight`，先例 `watermarkCvsWorker.ts:57-63`）。

**副作用纪律**（渲染调研结论，必须遵守）：工具的被动重绘（录制到达等）一律 `rerenderNonEditing` / `suppressRenderedCallback:true`——`notifyMainCvsRendered`（`mainCvsDispatcher.ts:88-103`）内的 undo 压栈 + 协作 op 捕获**只在非 suppress 路径**触发。只有真正修改了 save 的应用（§5.3）才走一次带回调的渲染。

### 2.3 save 修改通路：原地修改 + 一次渲染提交

调研结论（`stores/saveStore.ts`、`utils/resetterStore.ts`、`utils/undoStore.ts`、`models/collab/*`）：

- **没有事务 API**。普通 UI 操作的模式 = 在一次 JS 任务内改完响应式 save 对象 → 触发恰好一次带回调的 `renderMainCvs({})` → `notifyMainCvsRendered` 统一完成 undo 压栈（patch 式，`push` 无变化不产生历史项）+ `captureLocalOp`（diff 前后状态，元素**按 id/name keyed** 增量出 `$add/$rm/$upd`，id 稳定则 op 粒度细）。
- **缓存失效**：本地小改靠 mutator 增量维护派生缓存；改动面广的先例是 `stashStore.thaw`（`saveStore.save = clone(...)` → `resetDerivedStores()` → `await relaunchDerivedStores()`）。`resetDerivedStores` 清空 formalizedLine/staNameRect/textTagRect/lineExtend/cvsBlocks/pointLink/icon/namePosMemory 等派生缓存并结束编辑态；`relaunchDerivedStores` 重建 icon/staStyle/tagStyle 加载器与画布块。
- **绝对不可**：整体替换 `saveStore.save` 顶层引用（activePt/selected 引用悬空、undo 基线与 opBaseline 脱节，会把他人并发编辑误算成本地 op 广播）——除非走 `loadSaveIntoEditor`/`reloadSaveFromSnapshot` 的完整装配（代价是历史全丢，不适合工具）。
- **id 稳定性是协作 diff 的命门**：脚本输出必须保留原元素 id；新元素 id 由宿主 `saveStore.getNewId()` 分配后回填。
- 删除点/标签必须走 `saveStore.removePt/removeTextTag`（附带清 selectionGroups、触发 `deletedPoint/deletedTextTag` 钩子）——v1 不支持删除类操作，此坑留待 v2。

### 2.4 文件能力的宿主侧现成件

- **下载**：`components/sidebars/export/composables/useImageExport.ts:113-141` 的 `triggerDownload(blob, fileName)`——宿主注入 `CoreHostServices.fileSaver` 则交宿主落盘（web 未注入走浏览器 `<a download>` 兜底；tauri 注入系统另存为），**刻意只收 Blob**。dataURL 先 `fetch(dataUrl).blob()` 转换。文本统一 `new Blob([txt], {type:'text/plain'})`。
- **预览**：dataURL 直接 `<img :src>`，参考 `IconPreview.vue` 的 loaded/loading/err 状态机模式；文本直接 `<pre>`/只读 textarea。
- **已知宿主差异**：tauri 安卓的 fileSaver 走相册 MediaStore，**只收图片扩展名**，文本文件下载在安卓上会失败（`aarc-tauri/src/fileSaver.ts:53-56`）。v1 接受此限制（web/桌面正常），文档注明。

### 2.5 资源体系三层通道（照搬 staStyle 先例）

- **存档内**：`save.staStyles: StaStyleResource[]`（`{id(存档分配), name, code, copyrightOwner?, license?, caveats?, summary?, description?}`，代码全文嵌入）。自定义工具同构新增 `save.customTools: CustomToolResource[]`。
  > **2026-11-18 拍板改型（硬切断）**：`save.customTools` 不再内嵌 code，改为
  > icon 式引用 `CustomToolResource {id, name, url}`——三层通道只保留"账户级 +
  > 收藏/数据源引入引用"两层；参数值持久化在 `config.customToolParams`。见开头
  > 状态块改型记录。
- **账户级**：上传为 UserFile（`UserFileType.StaStyle = 3`，JSON 包装 `[{name, code, ...}]`，程序渲染头像缩略图）；可收藏、可作 dataSource 跨存档引入。
- **加载器**：`staStyleStore.ensureAllLoaded()`（代码快照比对增量重载、逐条失败隔离、`statuses` 供 UI），挂 `loadSaveIntoEditor` / `relaunchDerivedStores` / `disposeEditor`。
- 协作：`scanCollabIdSeed` 与 `opSummary` 纳入；后端 `SaveDiffService.CreateOptions()` KeyedArray 加 `staStyles`——`customTools` 需同步同样四处。

## 3. 总体架构

```
save.customTools: [{id, name, code}] ──customToolStore.ensureAllLoaded()──┐
                                                                            ▼
                                            逐条 createSandboxedCustomTool(code, 'res:{id}')
                                            （常驻 iframe 会话 + prelude/epilogue 拼接）
                                                                            ▼
                                                       注册表 customToolRegistry
                                            （key='res:{id}'；状态 loading/ready/errored）
        ┌───────────────────────────────┬──────────────────┬──────────────────┐
        ▼                               ▼                  ▼                  ▼
  ①操作 UI 声明                    ②绘图输出            ③文件生成           ④save 修改
  ui decls（握手获得，        draw(data,ctx,frame)   emitFile(name,file)  action 返回
  宿主生成表单+按钮）         layer 锚点声明          apis 注入（受控）    saveOps（白名单）
        │                               │                  │                  │
        ▼                               ▼                  ▼                  ▼
  CustomToolsConfig 栏目      renderMainCvs 锚点      工具文件列表 store    原地应用 save +
  （表单/按钮/文件列表/        回放 recordCanvas      （预览+triggerDownload） resetDerivedStores
  错误展示）                  录制（签名缓存）                            + relaunch + 一次渲染
```

与 staStyle 的本质差异：**staStyle 是"渲染管线内、按渲染单元认领"的被动扩展；自定义工具是"宿主主动驱动"的扩展**——宿主决定何时调 action、何时收集数据快照、何时应用 saveOps；绘图虽是被动路径，但只有"整帧一份录制、无 default 兜底概念（miss=当帧不画）"这一种形态。

## 4. 脚本 API 与沙箱协议

### 4.1 脚本形态（作者侧）

```js
register('customTool', {
    id: 'sta-align',
    displayName: '车站对齐',
    // ===== ① 必须：操作 UI 声明 =====
    ui: [
        { kind: 'param', name: 'spacing', label: '间距', type: 'number',
          default: 40, min: 10, max: 200, step: 5 },
        { kind: 'param', name: 'axis', label: '对齐轴向', type: 'enum', default: 'x',
          options: [{ value: 'x', label: '水平' }, { value: 'y', label: '垂直' }] },
        { kind: 'param', name: 'onlySta', label: '仅车站', type: 'boolean', default: true },
        // 按钮：kind:'action'；confirm 为可选的点击确认文案
        { kind: 'action', name: 'align', label: '执行对齐', confirm: '对齐选中的车站？' },
    ],
    // ===== 数据需求声明：宿主据此收集纯数据快照传入
    // （存档切片 + 派生切片，清单见 §4.3）=====
    needs: ['staRender', 'formalLines', 'config', 'cvsSize'],

    // ===== ④ 可选：action 处理（可返回 saveOps / files / 新 ui 声明）=====
    onAction(name, values, data) {
        if(name !== 'align') return
        const pts = data.points.filter(p => p.sta === 1)
        // …计算对齐位置…
        return {
            saveOps: pts.map(p => ({
                op: 'update', target: 'point', id: p.id,
                patch: { pos: [avgX, p.pos[1]] }
            }))
        }
    },

    // ===== ② 可选：绘图（每次主画布渲染时经录制回放绘制）=====
    layer: 'afterTextTags',            // 锚点：插入位置由脚本声明（枚举见 4.2）
    draw(data, ctx, frame) {           // ctx = RecCanvas 录制实现（逻辑坐标）
        ctx.strokeStyle = '#e0202044'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(0, guideY); ctx.lineTo(data.cvsSize[0], guideY)
        ctx.stroke()
    },

    // ===== ③ 可选：文件生成（也可在 onAction 里调 emitFile）=====
})
await new Promise(() => {})            // 挂起等待宿主调用；宿主 terminate() 时销毁
```

### 4.2 绘图锚点枚举（layer）

按 `renderMainCvs` 现有 pass 边界定义（每锚点对应"在该 pass 之后绘制"）：

| 锚点 | 位置 |
|------|------|
| `'afterBg'` | 导出背景填充后（最底，仅导出帧有实际内容时可见） |
| `'afterTerrain'` | 地形块后、sunken 标签前 |
| `'afterSunkenTags'` | sunken 标签后、团/线路前 |
| `'afterLines'` | 线路后、点前 |
| `'afterPoints'` | 点后、团+链接块前（station under 模式下在点之后即团块之前，语义随调度分支自动正确） |
| `'afterClusters'` | 团+链接块后、站名前 |
| `'afterStaNames'` | 站名后、非下沉标签前 |
| `'afterTextTags'` | 非下沉标签后、广告/水印(cover)前 |
| `'overAll'` | 最顶（afterMain 水印后） |

未声明 `layer`/`draw` = 不绘制。同一锚点上多个工具按注册表稳定序依次回放。回放用 `replayRecInstructions(intrs, ctx, identityResolver)`，save/restore 隔离由回放器负责。

> §11 追加：`'activeOverlay'` 是**独立第十锚点**（不在上表）——不在 mainCvs 调度分支内回放，而是由 activeCvs 每 50ms tick 实时回放（携带 `frame.selection` 实时选择态），不进导出。同一工具可同时声明上表锚点与 `'activeOverlay'`。详见 §11。

### 4.3 沙箱协议（prelude/epilogue + 握手 + 批量入口）

**prelude**：与 staStyle 的 `__mkStaCanvas` 同款录制 ctx 实现（直接复用/复制 recordCanvas 录制语义；不引入 `deferToDefault`/`drawNothing`——工具绘制没有委托概念，空录制=不画）。

**epilogue** 注册 `customToolHost` 服务：

| 入口 | 方向 | 说明 |
|------|------|------|
| `toolMeta()` | 宿主→沙箱 | 握手：返回 `{ id, displayName, ui, needs, layer }` + 能力探测（`draw`/`onAction` 是否存在）。宿主逐项校验（ui 声明走扩展版 `validateToolUiDecls`——param 项复用 `validateStyleParamDecls` 的单项校验，action 项校验 name/label/confirm） |
| `draw(data, frame, values)` | 宿主→沙箱 | 整帧一份录制：返回指令数组；脚本抛错返回 `{ $unitError }` 宿主按"不画"处理（非致命，与录制单元容错同哲学）；结构非法/校验失败 = 致命 errored |
| `onAction(name, values, data)` | 宿主→沙箱 | 按钮点击：传入当前 UI 值与数据快照；返回 `{ saveOps?, files?, ui? }`（均可选；`ui` 为整组替换的新声明，实现"动态声明"） |

**沙箱→宿主 apis 注入**（受控、参数结构化克隆）：

| api | 说明 |
|-----|------|
| `emitFile(name, file)` | `file = { type:'image', dataUrl } \| { type:'text', content }`；宿主校验（name 合法、image 须 `data:image/*;base64` 且 ≤256KB、text ≤64KB、每工具文件数 ≤32，超限拒绝并 warn）后入文件列表 store，UI 即时列出 |

**数据快照（data）**：宿主按 `needs` 声明收集**纯数据**（逐字段深拷贝去响应式 Proxy，同 `stripPointInfo` 的纪律），快照同时用于 draw 与 onAction。`needs` 之外的切片不收集（控制克隆开销）。切片分两类：

**A. 存档切片**（save 直出，深拷贝）：`points` / `lines` / `lineGroups` / `textTags` / `pointLinks` / `config` / `meta` / `cvsSize`。

**B. 派生切片**（宿主计算、不在 save 内、脚本基本不可能自行重算——2026-11-16 补充确认的关键需求）：

| 切片 | 内容 | 现成来源 |
|------|------|----------|
| `staRender` | **StaPointInfo 全量数组 + StaClusterInfo 数组**（含团轮廓 outline 多边形、bbox、maxStaSize、ill、切线 tangent、线路决议色 color.base/ref、站名 name/nameP/nameNormal、inCluster 等） | 直接复用 staStyle 收集管线（`staStyle/collect.ts` / `sceneCollect.ts`，几何/切线/团轮廓/决议色的计算全部现成），strip 后整体作为一份切片 |
| `formalLines` | 每线 formal 点序列（justify/45° 折算后的渲染路径顶点） | `formalizedLineStore.resolveFormalPts`（惰性缓存，命中时零成本），strip FormalPt 数组 |
| `staNameRects` | 站名渲染矩形（自动定位后的实际站名框） | `staNameRectStore` |
| `lineColors` | 线路决议色快照（含 span 实际色，未淡化口径） | 同 `staRender` 收集期的决议结果单独摊平一份（淡化等帧级状态 v1 不进数据，与 staStyle 录制哲学一致：签名变化才重跑，见 §4.4） |

派生切片的扩充原则：**凡"纯函数 of (save, config)、计算非平凡、staStyle 管线里已有现成实现"的数据，都以切片形式供给，不让脚本重算**。新增切片时优先复用既有 collect 代码而非新写计算。

### 4.4 录制缓存与失效（绘图路径）

照抄 staStyle 的"签名 → 缓存 → 批量往返"模型，但单帧整份（无逐单元）：

- **新鲜度（epoch 方案，不序列化大存档）**：原始设想 stamp = `JSON.stringify([data 快照, frame, ui 值])`——派生切片（尤其 staRender/formalLines）体积大，每帧 stringify 不可接受。改为：**渲染代际（epoch）**——以"数据变更提交"为代际边界：非 suppress 渲染（编辑提交/undo/远程 op/saveOps 应用，调研 §2.3）与整档替换（装载/快照装填/relaunchDerivedStores）时递增，保证"同 epoch 内 save 与派生缓存不变"。**suppress 渲染（录制到达/视图移动/参数改动触发的重绘）不得递增**——否则录制到达→重绘→缓存失效→重录，形成每帧一次沙箱往返的活锁（2026-11-19 生产实测修复：renderMainCvs 改为仅非 suppress 时 bump，undo/redo/stash.thaw 的代际推进改由 relaunchDerivedStores 显式承担）。缓存键 = `epoch + frame 签名（exporting/transparentMode/palette 的轻量 JSON）+ ui 值 JSON`；快照本身按 epoch 缓存一份，miss 时同步收集一次（collect + strip），同 epoch 内直接复用。frame 上下文含 `exporting` / `transparentMode` / `palette` / `cvsSize`（工具 palette 精简为 bgColor/lineWidth/ptStaSize 等常用项）。
- **miss 当帧**：不画（无 default 兜底），`queueMicrotask` 合帧后一次 `invoke('customToolHost.draw', ...)`；在途期间同缓存键不重复请求（含 pending 未消费与在途键两重去重——2026-12-07 修复 B：此前 pending 消费后 invoke 往返期间同键 miss 会重复积累，往返 > 帧 tick 时每个变化放大成两次 invoke 与两次到达渲染，对齐 staStyle/tagStyle 的 inFlightStamps 先例）；到达 → `validateRecInstructions` 校验 → 入缓存 → `recVersion++` → main 通道调 `onUpdate`（默认 `customToolUpdateRerender` → `envStore.sandboxUpdateRerender` 统一门控：`viewMoveLocked`/exporting 中跳过；激活对象静止在位时跳过并挂起，下次 pureClick 提交/点空白时统一拣拾——2026-12-07 修复 A，见 diy-sta-style/sandbox.md 对应条目）。**activeOverlay 通道到达不调 onUpdate**（2026-12-07 修复 D：录制只画在 activeCvs，50ms tick 自动回放最新缓存，主画布整帧渲染纯浪费）。
- **导出**：`exporting` 在 frame 里进 stamp；导出前预热照抄 `prepareStaStylesForExport` 新增 `prepareCustomToolsForExport()`（预热渲染 + `await whenRecordingsSettled()`），挂进 `renderMainCvsToSvgBlob` 与 PNG 导出路径。

## 5. 三大能力的宿主侧设计

### 5.1 操作 UI（必须）

- **声明**：`ui` 数组项三种 kind：`'param'`（复用 `StyleParamDecl` 五型 schema 与校验）、`'action'`（`name`/`label?`/`confirm?`）、`'list'`（结构化列表，见下条）。声明即文档，脚本不写任何 UI 代码。
- **值存储**：v1 **随存档持久化**（2026-11-18 拍板改型，取代 2026-11-16 内存态拍板）——
  `config.customToolParams: Record<注册表key, ToolValues>`，对齐 staStyleParams 先例；
  UI 表单直写该 map（响应式），随 save 保存/协作/undo。values 类型为
  `Record<string, JsonValue>`（标量 + 结构化列表数组），**只影响工具通道，
  不碰 styleParams 的标量 map**。
- **结构化列表（2026-11-16 新增需求）**：创作者声明元素字段与长度上下限，使用者点添加/删除维护元素：

  ```js
  { kind: 'list', name: 'rules', label: '替换规则', min: 0, max: 20,
    titleField?: 'keyword',   // 可选：元素摘要标题取自该字段值，缺省显示序号
    fields: [                 // 元素字段：标量五型，v1 不允许嵌套 list
      { name: 'keyword', type: 'string', label: '关键词', default: '', maxLength: 50 },
      { name: 'color',   type: 'color',  label: '颜色',   default: '#e02020' },
      { name: 'limit',   type: 'number', label: '阈值',   default: 5, min: 0, max: 100 },
    ] }
  ```

  宿主语义：
  - 初始值 = **min 个元素**（各字段取声明 default）；min=0 → 空列表。脚本读到的永远类型正确。
  - 添加（达 max 禁用）/ 删除（达 min 禁用）/ **上移/下移**（2026-11-16 拍板加入：首元素禁用上移、尾元素禁用下移；内存态值无 undo，排序只能经按钮，不提供拖拽）；**删除含非默认值的元素前弹确认**——UI 值内存态且不可撤销（undo 只管 save），这是唯一误操作破坏点。
  - 声明校验：name 在 ui 数组内唯一；min/max 有限整数 `0 ≤ min ≤ max ≤ 64`；fields 1~32 项、字段名元素内唯一（字段复用 `validateStyleParamDecls` 单项校验，剔除 scope/clusterUnique 两个样式专属语义）。
  - **ui 替换归一化**：onAction 返回新 ui（动态声明）或工具加载时，宿主对 values 归一化——丢弃未知键、列表截断/补默认至 [min,max]、标量类型不符回落 default。
  - 上限：列表值计入 values 总 JSON 上限 64KB。
  - v1 不做：列表嵌套、拖拽排序（排序经上移/下移按钮完成）。
- **动态性**：声明随握手传达为基线；`onAction` 返回的 `ui` 整组替换当前声明并触发表单重渲染——"动态声明"由这条低成本通道满足，不需要沙箱主动推送。
- **按钮交互**：点击 → `confirm` 弹确认（如有）→ 收集当前值 + 数据快照 → `invoke('customToolHost.onAction', ...)` → 按返回值依次处理：`saveOps` → §5.3 应用；`files` → §5.2 入列表；`ui` → 替换声明。invoke 失败/超时非致命（面板内报错，工具不 errored——action 是用户显式触发，与被动渲染失败降级语义不同；仅顶层 onError/握手失败/结构非法才 errored）。

### 5.2 文件生成（可选）

- 文件列表 store：`customToolStore.files: Map<工具key, ToolFile[]>`，`ToolFile = { name, type:'image'|'text', dataUrl?, content?, size, time }`。同名覆盖（最新一份胜出）。
- UI：工具面板内"文件"区块，图片缩略图预览（`<img :src=dataUrl>`）、文本前若干字符预览；每项"下载"按钮走 `triggerDownload(blob, name)`（dataURL 先 `fetch().blob()`；文本 `new Blob([content])`）。
- 生命周期：内存态，不随存档保存/协作；工具重载（代码变更）时清空该工具文件。

### 5.3 save 修改回传（可选，核心工程量）

**触发纪律（2026-11-16 拍板）**：saveOps 只接受来自按钮 action 的返回（用户主动触发）；draw/emitFile 通道结构上与 saveOps 无关，宿主应用入口 `applyCustomToolSaveOps` 只有 action 处理流程一个调用点。

**操作集格式（v1 白名单，按 id 寻址）**：

```ts
type CustomToolSaveOp =
    | { op: 'update', target: 'point', id: number, patch: Partial<ControlPoint可写字段> }
    | { op: 'update', target: 'line', id: number, patch: Partial<Line可写字段> }
    | { op: 'update', target: 'lineGroup', id: number, patch: Partial<LineGroup可写字段> }
    | { op: 'update', target: 'textTag', id: number, patch: Partial<TextTag可写字段> }
```

- **patch 字段白名单**：只允许各类型上"用户可编辑"的标量/坐标/枚举字段（如 `point.pos/dir/sta/name/nameS/nameP/...`，按各 Options 面板实际可编辑范围圈定），**不允许改 id、不允许改数组结构**（points/pts 等增删为 v2）。逐字段校验：数值有限、坐标二元有限、枚举值在合法集内、字符串长度上限（对齐各面板既有约束）。
- **应用通路**（调研结论 §2.3 的推荐路径，包装为 `applyCustomToolSaveOps(ops)`）：
  1. 全量校验 ops（结构/白名单/引用存在性；任一非法即整体拒绝并报错给用户，**不部分应用**——避免半修改状态）；
  2. 一次 JS 任务内**原地** patch（保留元素对象引用与 id）；
  3. `resetDerivedStores()` + `await relaunchDerivedStores()`（保守路径：不做逐 op 增量维护；代价是结束当前编辑态/取消激活——工具操作本就是离散批量操作，可接受）；
  4. 恰好一次 `useMainCvsDispatcher().renderMainCvs({})`（非 suppress）→ undo push（= 用户一步撤销）+ `captureLocalOp`（id 稳定 → keyed 增量 diff → op 体积可控）+ 渲染。
- **防重入**：应用期间置 `applying` 标志，应用在途时该工具 action 禁用（防止连点产生交错修改）。
- **面板反馈**：应用成功后 toast/状态行显示"已应用 N 项修改，可撤销"；失败显示错误且 save 未变（第 1 步先行校验保证原子性）。

## 6. 状态机与失败降级

| 状态 | 进入条件 | 行为 |
|------|----------|------|
| `loading` | 会话创建后、握手前 | 面板显示加载中 |
| `ready` | `toolMeta` 握手成功且声明校验通过（非法声明项逐项 warn+丢弃，非致命——同 styleParams 先例） | 全能力可用 |
| `errored` | 脚本顶层错误/未注册 customTool/握手超时/draw 返回结构非法或校验失败 | 面板显示 `errorMessage`；绘制跳过；action 禁用。**不**影响其他工具 |

单 action 抛错 → invoke reject，面板内报错，工具保持 ready。`disposeEditor` 时逐工具 `dispose()`（terminate 会话 + 退订）。

## 7. UI 设计（工具箱折叠区域，2026-11-18 修订：替代原"core 侧栏目"方案；
## 管理入口已落地：工具箱尾部"管理自定义工具"按钮 + CustomToolsManage.vue
## 弹窗，见开头状态块批次 D 记录）

新增 `components/sidebars/configs/CustomToolsConfig.vue` 栏目，结构对齐 `StaStylesConfig.vue`：

- 工具列表（`save.customTools` 条目）：name + 状态徽标（loading/ready/errored + errorMessage 展开）+ 启用勾选（§8 开放问题 4）；
- 每个 ready 工具一节：
  - **操作表单**：按声明生成三类控件——param 行、action 按钮、结构化列表（列表区 = 标题栏（label + "n/max" 计数 + 添加按钮）+ 元素卡片（序号/可选摘要 + 字段控件 + 上移/下移/删除）；达 min/max 时禁用对应按钮；删除非默认元素前确认）；
  - 字段控件与 param 完全同构：把 `StyleParamsForm.vue` 内联的 v-if 控件分发抽成单个 `StyleParamControl.vue`，param 行与列表元素字段共用（小重构，避免两套控件行为漂移）；
  - **文件区块**（有文件时显示）：预览 + 下载；
  - **应用反馈**行。
- "从收藏选择自定义工具"入口 + "上传为资源"入口（编辑代码弹窗 + 握手预检，对齐 staStyle 的 `uploadStaStyleAsResource`——预览/握手失败即中止上传）。
- `DataSourcesConfig.vue` 类型下拉加 `'customTools'` + "脚本将在沙箱中执行"提示（staStyles 先例：默认不开 autoUpdate）。

## 8. 开放问题（实施前需拍板）

1. ~~**UI 声明的动态性**~~ **已拍板（2026-11-17，批次 B 落地）：v1 = 握手静态声明 + `onAction` 返回 `ui` 整组替换**（§5.1）；不做沙箱主动推送。
2. ~~**UI 值持久化**~~ **已拍板（2026-11-16 内存态 → 2026-11-18 拍板改型：随存档持久化）**——`config.customToolParams: Record<注册表key, ToolValues>`，对齐 styleParams 先例（§5.1）；UI 直写、随 save 保存/协作/undo。
3. ~~**绘图锚点集合**~~ **已拍板（2026-11-16）：§4.2 的 9 锚点够用**（含 `'afterBg'`，保留——导出场景可用）。
4. ~~**工具启用状态**~~ **已拍板（2026-11-16）：工具默认开启**（无兜底概念，禁用列表语义反直觉）。与之配套的**写 save 触发纪律**：`saveOps` 只存在于 `onAction` 返回通道（§4.3），宿主仅在按钮点击时 invoke `onAction`——渲染钩子与 `emitFile` 通道在结构上无法携带 saveOps（draw 返回值按指令数组校验、emitFile 签名只收文件），"写 save 只能由用户主动触发"由通道设计保证，无需额外门禁。实现纪律：`applyCustomToolSaveOps` 只有按钮处理流程一个调用点；应用在途按钮禁用（防重入）；action 声明的 `confirm` 作为用户确认闸。残余风险：脚本可做"合法但出乎意料"的修改，v1 以应用后反馈（N 项修改）+ undo 一步撤销兜底，应用前差异预览留作增强。禁用列表存 `config.customToolDisabled: string[]`。
5. ~~**saveOps v1 范围**~~ **已拍板（2026-11-17，批次 B 落地）：仅 `update` 类**（§5.3，白名单见 `validate.ts`）。增删类（含 `removePt` 附带逻辑）v2。
6. ~~**needs 切片粒度**~~ **已拍板（2026-11-16）：两类切片**——存档切片 8 个（save 直出）+ 派生切片 4 个（`staRender`/`formalLines`/`staNameRects`/`lineColors`，见 §4.3）；凡"纯函数 of (save, config)、计算非平凡、staStyle 管线有现成实现"的数据都以切片供给，不让脚本重算。派生切片新鲜度走 epoch 方案（§4.4），不逐帧序列化。字段级细粒度留 v2。
7. **工具绘图与 staStyle 的相互遮挡**：工具锚点 `'afterPoints'`/`'afterClusters'` 与 clusterZOrder under/over 两种模式组合下语义随调度分支自然确定（锚点绑定 pass 边界，不绑定"车站之下/之上"的相对语义），文档注明即可，不做特殊处理。
8. **tauri 安卓文本文件下载失败**：v1 接受（web/桌面正常），在栏目 UI 中对文本下载失败给出明确报错。
9. ~~**沙箱感知编辑器选择态**~~ **已实施（2026-11-18，见 §11 实施记录）**：选中态走 activeCvs 实时通路（新锚点 `activeOverlay`，liveSelection 进 frame 与实时签名，绕开 epoch 缓存）；站点列表为宿主派生切片 `staLists`（与 sliceEditor 显示信息一致）。

## 9. 改动范围清单

### 9.1 aarc-core（机制与宿主）

| 文件 | 改动 |
|------|------|
| `src/models/save.ts` | `Save.customTools?: CustomToolResource[]`；`CustomToolResource` 类型（镜像 `StaStyleResource`） |
| `src/models/save/saveNormalize.ts` | ~~默认空数组填充~~ 未做（批次 A 偏差：对齐 staStyles 先例，可选字段不 fillDefault，消费端 `?? []`） |
| `src/models/save/dataSourceOps.ts` | merge 目标加 `save.customTools`（按 name 去重、覆盖保 id） |
| `src/models/cvs/recordCanvas/toolUi.ts`（新增） | `ToolUiDecl` 三类声明（param/action/list）+ `validateToolUiDecls`（param 项与 list 字段委托 `validateStyleParamDecls` 单项校验）+ `normalizeToolValues` 值归一化 |
| `src/models/customTool/`（新增目录） | `types.ts`（CustomTool 接口/状态/锚点枚举/needs 切片）、`sandboxHost.ts`（prelude/epilogue、SandboxedCustomTool、createSandboxedCustomTool、录制缓存）、`validate.ts`（saveOps/文件校验）、`applySaveOps.ts`（§5.3 应用通路）、`registry.ts`、`collect.ts`（needs 快照收集+strip） |
| `src/models/stores/customToolStore.ts`（新增） | `ensureAllLoaded`/增量重载/逐条失败隔离/`statuses`/values/files/disposeAll；挂 `loadSaveIntoEditor`/`relaunchDerivedStores`/`disposeEditor`（`resetterStore.ts:104-110`、`editorSession.ts`） |
| `src/models/save/customToolResourceOps.ts`（新增） | `uploadCustomToolAsResource`（仿 `staStyleResourceOps.ts`；头像缩略图：v1 可省略或用固定占位图） |
| `src/models/cvs/dispatchers/mainCvsDispatcher.ts` | renderMainCvs 各锚点边界插自定义 pass（按 layer 分组、注册序回放、save/restore 隔离）；`prepareCustomToolsForExport()` |
| `src/components/sidebars/export/composables/useImageExport.ts` | PNG 导出路径挂预热（对齐 `prepareStaStylesForExport` 调用点） |

### 9.2 aarc-core（UI）

| 文件 | 改动 |
|------|------|
| `src/components/sidebars/configs/CustomToolsConfig.vue`（新增） | 工具栏目（§7） |
| `src/components/sidebars/configs/shared/ToolUiForm.vue`（新增） | 按声明生成三类控件（param 行 / action 按钮 / 结构化列表） |
| `src/components/sidebars/configs/shared/StyleParamControl.vue`（新增） | 单控件组件（五型分发），从 `StyleParamsForm.vue` 抽取，供 param 行与列表元素字段共用 |
| `src/components/sidebars/configs/DataSourcesConfig.vue` | 类型下拉加 `'customTools'`（批次 A 已补 typeLabel 条目；收藏取用按钮随批次 D 剩余交付） |
| 侧栏注册处 | 加栏目入口 |

### 9.3 后端与其他

| 文件 | 改动 |
|------|------|
| `AARC.WebApi/Models/DbModels/Enums/UserFileType.cs` | 加 `CustomTool` 枚举值；**跑 `gen-ts-client` 重新生成 ts 客户端** |
| `AARC.WebApi/Services/Saves/SaveDiffService.cs` | `CreateOptions()` KeyedArray 加 `customTools`（⚠️ 对应 AGENTS.md save.ts 同步义务） |
| 协作：`collabStore.scanCollabIdSeed` / `opSummary` | 纳入 `customTools` |
| `aarc-web/src/App.vue` | `'customTool' → UserFileType.CustomTool` 映射 |
| `aarc-tauri` | 无改动（下载走既有 fileSaver 注入；安卓限制见 §8.8） |

### 9.4 测试

- `sandboxCustomTool.test.ts`（仿 `sandboxStaStyle.test.ts`）：假会话覆盖握手/声明校验降级/action 往返/draw 缓存命中与缓存键失效/errored/单 action 抛错非致命；prelude/epilogue 用本地 eval 模拟参数注入做真实代码验证。
- `toolUi.test.ts`：三类声明校验（含 list：min/max 关系、字段重名、嵌套拒绝）+ `normalizeToolValues` 归一化（未知键丢弃/截断补默认/类型回落）。
- `applySaveOps.test.ts`：白名单/字段校验/原子性（非法即整体拒绝）/原地 patch id 稳定/reset+relaunch 调用。
- `customToolStore.test.ts`（仿 `staStyleStore.test.ts`）：注册/失败隔离/增量重载/移除注销。
- ~~mainCvsDispatcher：锚点回放顺序（identity resolver 断言指令落点）。~~（批次 C：`customToolRender.test.ts` 3 例）
- ~~`AARC.Diff.Test`：`customTools` 字段 diff 用例一条。~~（批次 E：`DiffGeneratorCustomToolsTests` 3 例——改码/增删/换序）
- 完成后手动验证：上传示例工具（对齐+绘图+文件三合一）→ 编辑器内完整走通。

### 9.5 文档

- 本文档（实施批次与开放问题拍板结论回写）。
- ~~`docs/diy-custom-tool/authoring/agent-brief.md`（作者契约：能力四件套、ui 声明、saveOps 白名单、needs 切片、纯函数纪律、无 DOM/网络/异步）。~~（批次 E 已交付；含 §11 的 `activeOverlay`/`frame.selection`/`staLists` 取用契约）
- `docs/resources/` 如需补"CustomTool 变为资源"实施回写。

## 10. 推荐实施步骤

依赖关系：A → B →（C、D 可并行）→ E。

**批次 A（数据模型 + 资源管线 + 加载器）**
1. `save.ts`/`saveNormalize.ts`/`dataSourceOps.ts` 新字段与合并目标；后端 `UserFileType` + `SaveDiffService` + gen-ts-client；协作 scan/opSummary。
2. `customToolStore` 加载器（ensureAllLoaded/失败隔离/挂载装配序列）。
3. 全量单测 + dotnet build（`dotnet build AARC.WebApi/AARC.WebApi.csproj -o temp-build`）。

**批次 B（沙箱协议 + 宿主会话 + saveOps 应用通路）**
1. `recordCanvas/toolUi.ts` 三类声明校验 + `normalizeToolValues`；`customTool/sandboxHost.ts`（prelude/epilogue/toolMeta/draw/onAction/emitFile api/录制缓存）。
2. `applySaveOps.ts` 校验 + 原地应用 + reset/relaunch + 一次渲染提交。
3. 单测：sandboxCustomTool + applySaveOps。

**批次 C（绘图接入）**
1. mainCvsDispatcher 锚点 pass + `prepareCustomToolsForExport` + 导出路径挂接。
2. 锚点回放顺序测试。

**批次 D（UI 栏目）**
1. `StyleParamControl.vue` 抽取（供 StyleParamsForm 与列表字段共用）；`ToolUiForm.vue`（param/action/结构化列表三类控件）；`CustomToolsConfig.vue` + DataSourcesConfig 加项 + 上传入口。
2. 手动端到端验证（示例工具：结构化列表 + 绘图 + saveOps 走通）。

**批次 E（收尾，已落地 2026-11-18）**
1. ~~测试补齐（§9.4 剩余）；`AARC.Diff.Test` 用例；`node scripts/add-license-headers.mjs --write`。~~（Diff 专项 3 例绿；§9.4 其余条目随批次 B/C/§11 已交付）
2. ~~作者契约文档；本文档回写拍板结论。~~（`authoring/agent-brief.md` 已交付；§8 开放问题全部拍板/实施完毕）
3. 全量测试 + `pnpm --filter aarc-core type-check` / `pnpm --filter aarc-web type-check`。

**批次 D 剩余（已落地 2026-11-18，随拍板改型一并交付）**：~~工具管理入口
（上传/收藏取用/启用禁用）与 DataSourcesConfig 收藏入口~~——管理入口 =
ToolBox 尾部按钮 + `CustomToolsManage.vue` 弹窗；DataSourcesConfig 收藏按钮
与 `'customTools'` 类型下拉均已就位。见开头状态块批次 D 记录。

## 11. 追加需求：沙箱感知编辑器选择态（2026-11-18 追加；**已实施**，2026-11-18）

**需求**：让工具脚本能感知"用户当前在编辑器里选了什么"，共三项：

1. **当前单个选中项**（active-*）：`envStore` 的 `activePt` / `activeLine` / `activeTextTag`（控制点本体/站名激活、线路激活、标签激活）。
2. **多个选中项**：`selectionStore.selected`（框选/多选集合）。
3. **站点列表（sliceEditor 内显示的同款列表）**：sliceEditor（`components/sidebars/options/slices/sliceEditor.ts`）表格的行语义——"某条线路的 `pts` 顺序 ↔ 沿线站点"的组装列表。

**现状缺口**（2026-11-18 核对结论，批次 A–D 落地后仍成立）：

- 三项均无直接通路。沙箱入口协议只有 `draw(data, frame, values)` /
  `onAction(name, values, data)`；`data` 的 needs 白名单（§4.3）全部是存档切片与
  渲染派生切片，不含任何 envStore/selectionStore 状态；`frame`
  （`ToolRenderFrameContext`）只有 `exporting` / `transparentMode` / `cvsSize` /
  `palette`。
- 架构障碍：选择态是**视图状态**——点选/框选不改变 save，不驱动渲染提交，
  因此不会 bump `toolDataEpoch`（§4.4）；epoch 快照缓存按 [needs, epoch] 键控，
  选择态若走 needs 切片会拿到陈旧快照（同类取舍先例：staRender 特意
  `skipViewFilter`，防视口状态漂移破坏缓存键）。
- 设计文档中选中态仅出现在 §2.3 的引用悬空警告与 §4.1 示例 action 的 confirm
  文案（"对齐选中的车站"）——v1 数据通路并不支撑该示例用法，本追加需求即补此缺。

**方案（已拍板，2026-11-18）**：

- **选中态（需求 1、2）：走 activeCvs 实时通路（新锚点 `activeOverlay`），
  不进 mainCvs 的 epoch 缓存体系**。渲染调研结论：编辑器有轻/重两层渲染——
  轻层 `activeCvs`（50ms 轮询 + somethingActive 即时补帧，`Cvs.vue:101-122`；
  编辑期间 mainCvs 被 `insnif` 整帧隐藏，由 active 层独挑实时显示；
  `activeCvsDispatcher.ts:87-89` 还有"只画不写共享缓存、main 被抑制期间仍正确"
  的成文纪律），重层 `mainCvs`（编辑 commit 后 `renderMainCvs({})` 非 suppress
  收口，undo/op 捕获在 `notifyMainCvsRendered`）。选择态是视图状态、bump 不了
  `toolDataEpoch`，与 mainCvs 的缓存键哲学天然相斥；activeCvs 本就是"实时响应
  编辑"的层且用户侧明确豁免缓存顾虑——选中感知工具放这里语义最正。
  - **锚点形态**：`CustomToolLayer` 新增 `'activeOverlay'`（独立于 §4.2 的 9
    锚点，不混入 mainCvs 锚点枚举的调度分支），只在 active 层回放；**不进导出**
    （导出走 mainCvs，该锚点导出语义天然缺席，文档与作者契约注明；需要导出
    可见的绘制仍走原 9 锚点）。同一工具可同时声明 mainCvs 锚点 + activeOverlay。
  - **重录纪律**：每个 50ms tick 只做**同步回放最近一份录制**（命中时零
    sandbox 往返，成本等同一次普通 canvas 调用）；仅当**实时签名**变化才重新
    invoke 沙箱。签名 = `toolDataEpoch` + `activePt/activeLine/activeTextTag` id +
    `movingPoint/movingTextTag` + selection 版本 + ui 值 + active 层 block key
    （视图移动换 key，天然纳入）。miss 当 tick 不画、录制到达后由下一 tick
    自动上屏（复用既有 pendingDraw/批量往返管线，onUpdate 指向 active 层重绘
    而非非编辑重绘）。拖动中签名每 tick 均变 → 约 20 次/秒 invoke；若实测偏吵，
    "拖动中"可节流至 ≥100ms（实施时的调参项，非拍板项）。
  - **数据新鲜度（关键坑）**：拖动中 `movingHandler` 直接改 save 但不触发渲染，
    `toolDataEpoch` 不 bump——active 通路**绕开 `getToolData` 的 [needs, epoch]
    缓存**，每次请求现 collect（或定义受限 needs 子集：只含激活/选中对象的小
    切片，50ms 一份 JSON 拷贝成本可控）。
  - **liveSelection 进 frame**：active 通路的 frame 增加
    `selection: { activePtId?, activeLineId?, activeTextTagId?, selectedPtIds:
    number[] }` 纯 id 快照（不给对象引用，防脚本持有宿主侧响应式对象），进实时
    签名——选中/拖动变化即重录，实时性由签名兜底。拖动期间 active 位置跟随
    save（拖动帧天然反映最新 `pos`，不冻结按下时刻）。
  - **集成点与短路**：钩子挂 `renderActiveCvs` 末尾（`renderCursor` 之后，
    `activeCvsDispatcher.ts:153`）；`noNeedActiveCvs` 空转条件
    （`activeCvsDispatcher.ts:63-67`）追加"存在 ready 且声明 activeOverlay 的
    工具"，否则无选中时整层 invisible、钩子永远没机会画。
  - **tick 内绝不 await**：sandbox invoke 全异步，保持 50ms 轮询的轻量性质。
- **站点列表（需求 3）已拍板（2026-11-18）：宿主派生切片**——按 §4.3 派生切片扩充原则新增 needs 切片（形态对齐 sliceEditor 行语义："某条线路的 `pts` 顺序 ↔ 沿线站点"组装列表，含自交点/索引解析），**关键约束：内容必须与 sliceEditor UI 显示的信息一致**（同一份解析逻辑/同源数据，禁止脚本自推导造成第二份口径）。实现时复用 `resolveSliceEndpoints`/`sliceResolverStore` 的端点解析，注意其派生缓存的 epoch 新鲜度。
  - 弃选"脚本自推导"（points+lines 原料自行组装）：每个工具各写一遍组装逻辑，且与 sliceEditor 口径漂移风险不可控。
- **弃选备选**：选中态进 mainCvs `ToolRenderFrameContext` 的原候选方案（选中态
  bump 不了 epoch、进缓存键与否两难、还需为选择变化新增重绘触发通路）——被
  activeOverlay 方案全面替代。

**实施记录（2026-11-18，+8 单测，全量 1617 绿，双端 type-check 通过）**：

- **同源实现上移**（"与 sliceEditor 一致"的落实方式）：
  - `CellRole/CellInfo/getCellInfo/buildCellInfoMap` 自 `sliceEditor.ts` 上移至
    `models/stores/saveDerived/slice/sliceCellInfo.ts`，sliceEditor.ts 仅 re-export；
  - 站点行经 `models/stores/saveDerived/slice/staList.ts` 的
    `collectLineStaListStations(line)` 抽取（与 SliceEditorTable 的 stations
    computed 逐字段同逻辑），SliceEditorTable.vue 已改用共享实现；
  - `staLists` 切片 = 每线 `stations`（共享函数）+ `timeSlices/styleSlices`
    （该线过滤副本）+ `rows`（共享 buildCellInfoMap + `sliceResolverStore`
    同一解析缓存），实现于 `collect.ts`。
- **实时签名最终形态**：`epoch|frame|values|liveState`——比拍板原文多
  `liveState`（激活/选中对象的实时坐标 + moving 标志；frame.selection 只含
  id）。原因：只含 id 时拖动期间签名不变，缓存命中会让工具拿到拖动前录制；
  坐标进键后"拖动中每 tick 重录"的拍板预期才成立。视图 block key 未纳入签名：
  active tick 每 50ms 全量回放最近录制且 CvsContext 为逻辑坐标，视图移动天然
  被覆盖，无需进键（比拍板讨论少一项，属简化）。
- **双通道录制缓存**：`SandboxedCustomTool.getDrawRecording` 增可选 `liveKey`
  参数——缺省 main 通道（epoch 键），提供时 active 通道（实时签名键），
  两通道各自缓存/排队互不挤占，同一时刻仍只允许一个在途 invoke
  （active 优先）。`fail()`/`hasPendingDraw()` 覆盖两通道。
- **响应式依赖细节**：`hasActiveOverlayTools()` 借
  `customToolStore.statuses` 建立依赖，须**逐项读 state**（`statuses.map(s =>
  s.state)`）——只读数组引用追踪不到 push/整项替换，computed 不会因工具
  加载重算，`noNeedActiveCvs` 会持续隐藏 active 层（此坑有测试锁定）。
- **onUpdate 通道分工（2026-12-07 修复 D 修订）**：activeOverlay 通道录制到达**不调
  onUpdate**——录制只画在 activeCvs，active tick（50ms 轮询）下一帧自动回放最新缓存
  上屏，主画布整帧渲染纯浪费（修复前取消选中一次 liveKey 变化会带来 1–2 次主画布
  整帧渲染，实测见 temp 日志排查与 dragRerenderRepro.test.ts 回归）。main 通道
  （9 锚点）到达仍走默认 `customToolUpdateRerender`（非编辑重绘）。
- **导出排除**：`listDrawableSandboxedTools()`（导出预热）排除 activeOverlay
  工具；`CUSTOM_TOOL_LAYERS` 保持 9 锚点不变，握手白名单用新增的
  `CUSTOM_TOOL_ALL_LAYERS`（9 + activeOverlay）。

**实施触及面（已全部落地）**：

| 文件 | 改动 |
|------|------|
| `src/models/stores/saveDerived/slice/sliceCellInfo.ts`（新增） | CellInfo/角色判定上移（UI 与工具切片同源的唯一实现） |
| `src/models/stores/saveDerived/slice/staList.ts`（新增） | `collectLineStaListStations`（SliceEditorTable 与 staLists 切片共用） |
| `src/components/sidebars/options/slices/sliceEditor.ts` | 移除已上移代码，re-export 保持 import 路径 |
| `src/components/sidebars/options/slices/SliceEditorTable.vue` | stations computed 改用共享函数 |
| `src/models/customTool/types.ts` | layer + `'activeOverlay'`（`CUSTOM_TOOL_ALL_LAYERS`）；needs + `'staLists'`；frame 增 `selection?: ToolLiveSelection`；`StaListsSliceEntry` |
| `src/models/customTool/collect.ts` | `staLists` 收集；`getToolDataFresh`（绕 epoch 缓存现收）；`getToolLiveSelection`/`getActiveToolFrameContext`/`getActiveToolLiveState` |
| `src/models/customTool/sandboxHost.ts` | 双通道录制缓存（`liveKey`）；握手 layer 白名单用 `CUSTOM_TOOL_ALL_LAYERS` |
| `src/models/customTool/render.ts` | `renderActiveToolsAt`/`hasActiveOverlayTools`；导出预热排除 activeOverlay |
| `src/models/cvs/dispatchers/activeCvsDispatcher.ts` | `renderActiveCvs` 末尾挂钩子；`noNeedActiveCvs` 追加 `hasActiveOverlayTools()` 条件 |
| `src/tests/unit/customToolActiveOverlay.test.ts`（新增） | 握手入册/miss 与回放/拖动现收/selection frame/noNeedActiveCvs 联动，5 例 |
| `src/tests/unit/customToolStaLists.test.ts`（新增） | 同源一致性/可克隆/epoch 失效，3 例 |

**验收口径**：~~（剩余项）~~ `docs/diy-custom-tool/authoring/agent-brief.md`
（批次 E 交付）已包含"选择态/activeOverlay/staLists"取用契约；§4.1 示例
（对齐选中车站）在契约文档（§5.3）中转正。

## 12. 追加需求：工具驱动选中态与视口（2026-11-19 追加）

**需求**：让工具脚本能**修改**编辑器的选中态与视口——选中一个/多个点、
激活一条线路、多选集合重建，以及把用户视口移动到指定位置/元素。两项先例：
站点搜索（`NameSearch.vue` 的 `centerOnPt`：focusViewToPos + activePt +
cursorPos 三行）与线路聚焦（`lineFocusorStore`，按 id 解析 + 无效静默）。

**现状缺口**：§11 只给了选中态的**读**通路（activeOverlay 的
`frame.selection`）；写通路与视口通路完全缺失——`needs` 切片全是存档/
派生数据，saveOps 白名单只覆盖 save 内四类元素。

**方案（已拍板）**：走**受控 apis 注入**（与 `toolHost.emitFile` 同构），
不走 saveOps——选中态（envStore/selectionStore）与视口（cvsFrameStore）
是视图状态，不进 save/undo/协作 diff（§2.3 既定结论）。两个新 api：

```js
// 沙箱内（onAction 里调用；draw 走录制缓存，签名不变的帧不执行脚本，不可靠）
toolHost.select({ activePtId: 42, ptIds: [1, 2, 3], mode: 'replace' })
toolHost.focusView({ pos: [x, y] })   // 或 { ptId } / { lineId }（宿主解析坐标）
```

- **`toolHost.select(payload)`**：`activePtId/activeLineId/activeTextTagId`
  （缺省=不触碰该项激活）、`ptIds/textTagIds`（多选集合）、`mode`
  （`'replace'` 缺省=清空选区后重建；`'add'`=并入）。宿主应用走
  站点搜索/多选的**现成正确姿势**：replace = `selectionStore.clear()`
  （成对释放协作锁）+ `applyGroups`（id 解析回对象、乐观加锁）；
  激活点顺带 `cursorPos`（对齐 centerOnPt）。
- **`toolHost.focusView(payload)`**：三选一——逻辑坐标 `pos` / `ptId`
  （取点坐标）/ `lineId`（取线路 pts 质心为代表点）；宿主统一走
  `cvsFrameStore.focusViewToPos`（缩放至适配比例 + 平移居中，触发既有
  viewMove 重绘通路，零新渲染接线）。
- **校验**：结构/上限在 `customTool/validate.ts`（条数 ≤1024、坐标有限）；
  **id 引用存在性预检在应用侧**——任一 id 找不到即整体拒绝并 throw
  （经 sandbox-runner handler 通道变成沙箱侧 rejection，与 emitFile
  超限同语义，脚本能感知）。**原子性**：先全量预检再变更，不半应用。
- **通道接线**：`sandboxHost.defaultSessionFactory` 的 apis 声明
  `methods:['emitFile','select','focusView']`，handlers 校验后调
  `options.onSelect/onFocusView` 回调（sandboxHost 不引 store，保持可
  测试）；`customToolStore` 在 ensureAllLoaded 时注入宿主实现
  （新文件 `customTool/applyViewOps.ts`）；lab 驱动的本地会话同样接真实
  实现——lab 自动获得第五项能力的 headless 验证（报告计
  `viewOps.selects/focusViews`）。
- **渲染通路**：激活/选中变化由 activeCvs 既有 50ms 轮询 +
  somethingActive 即时补帧自动上屏（§11 通路复用，无新接线）；
  视口移动由 scaler 的 viewMoveHandler 触发重绘。
- **协作语义**：与编辑器自身行为对齐——激活点/线不加协作锁（站点搜索
  同款），多选经 trySelectWithLock 乐观加锁（他人已锁的对象自动跳过）。

**实现触及面**：`customTool/types.ts`（载荷类型）、`validate.ts`（两项
校验器）、`sandboxHost.ts`（apis 声明 + handlers + options）、
`applyViewOps.ts`（新增，宿主应用）、`customToolStore.ts`（接线）、
lab 驱动与 lab 示例工具（lab-guide 加"定位并选中"action）、
`customToolHostApis.test.ts`（新增单测）、作者契约新一节。
**不碰 save.ts**（视图状态不进存档，无 SaveDiffService 同步义务）。
