# DIY 脚本扩展体系：公共机制总览

> 本文是四个 `diy-*` 设计文档目录的**公共入口**——车站样式（diy-sta-style）、
> 文字标签样式（diy-tag-style）、自定义工具（diy-custom-tool）、样式参数
> （diy-style-params）共享同一套底层机制，本文列出公共部分并指向各机制的
> 权威详细文档；各专项目录只保留自身特有的协议与差异。
> 目标读者：三类脚本创作者、实现新扩展类型的开发者。

## 1. 四类扩展的关系

| 扩展类型 | 目录 | 脚本入口 | 驱动模型 | 录制 paint |
|---------|------|---------|---------|-----------|
| 车站样式 staStyle | `../diy-sta-style/` | `register('staStyle', …)` | 被动（渲染管线按单元认领） | ColorRef（逐帧解析） |
| 标签样式 tagStyle | `../diy-tag-style/` | `register('tagStyle', …)` | 被动（单管线逐标签） | ColorRef（逐帧解析） |
| 自定义工具 customTool | `../diy-custom-tool/` | `register('customTool', …)` | **宿主主动驱动**（握手/action/锚点回放） | 纯字符串（v1） |
| 样式参数（机制，非扩展类型） | `../diy-style-params/` | 注册对象的 `params` 数组 | 声明 + 三层决议 | —（staStyle/tagStyle 共用；工具复用其声明 schema 做操作 UI） |

四者的信任边界、录制画布、沙箱会话、lab 工作区、资源化通道完全同构——
tagStyle 文档自述"机制与车站样式同构"，customTool 文档自述"大量复用
staStyle 的结论与代码，不再重复论证"。

## 2. 公共机制清单（权威文档指向）

### 2.1 沙箱与信任边界

- iframe 隔离 + `@aurouscia/sandbox-runner` 常驻会话、`register`/`call`/
  `apis` 协议、危险全局摘除、调用超时——**权威**：
  [../diy-sta-style/sandbox.md](../diy-sta-style/sandbox.md)（集成设计）与
  [../diy-sta-style/README.md](../diy-sta-style/README.md) §5。
- **prelude/epilogue 拼接**模式：宿主 prelude 提供受限 ctx 实现，epilogue
  注册宿主批量入口；customTool 的宿主入口必须先于用户脚本注册
  （用户脚本以 `await` 挂起是合法收尾，见 diy-custom-tool 状态块的
  epilogue 顺序修复记录）。
- 脚本硬约束（三类相同）：**无 DOM、无网络、无异步定时器**；
  `register` 必须同步顶层调用；数值必须有限；信任边界内脚本是唯一用户代码。

### 2.2 recordCanvas 录制/回放（三类脚本共用的绘制指令格式）

- 领域无关层 `src/models/cvs/recordCanvas/`：RecCanvas 受限 2D 子集 +
  双适配器（recorder/executor）+ `replayRecInstructions` 回放 +
  `validateRecInstructions` 校验（白名单 + 参数有限性 + 条数/体积上限 +
  save/restore 配对平衡）。变换指令（save/restore/translate/rotate，
  2026-12-08）的设计/性能/兼容性论证见 [record-transform.md](record-transform.md)。
- **纯函数纪律**：绘制不是每帧执行——宿主按签名缓存录制并回放，签名不变
  的帧根本不跑脚本；不做动画/随机/累积状态。
- 单元容错：单帧/单元抛错返回 `$unitError`（非致命，该帧不画/回退）；
  顶层错误/未注册/结构非法 = errored 永久降级（不影响其他资源）。
- **权威**：diy-sta-style/README.md §4（API 设计）与 §3（输入面）；
  tagStyle 的 defer/none 委托语义、customTool 的"空录制=不画"差异在各
  专项目录。

### 2.3 声明式参数（style params）

- `StyleParamDecl` 五型（number/boolean/color/enum/string）+ 逐项降级校验 +
  三层决议（单元级覆盖 ?? 全局值 ?? 声明默认）——**权威**：
  [../diy-style-params/README.md](../diy-style-params/README.md)。
- staStyle/tagStyle 用其做渲染参数；customTool 复用同一 schema 做操作 UI
  的 param 控件与结构化列表字段（剔除 scope/clusterUnique 样式语义）。

### 2.4 资源三层通道

- 存档内条目（staStyle/tagStyle 内嵌 code；customTool 改型后为 icon 式
  `{id, name, url}` 引用）→ 账户 UserFile 上传 → dataSource 跨存档合并
  （fetch 体积 256KB 脚本档、条目数 32 上限）。
- merge 语义：按 name 判重、`overwriteSameName` 决定覆盖保 id、
  新条目分配存档 id（禁止依赖固定 id，一律按 name 查找）。
- **权威**：各专项目录的资源化批次记录；customTool 的引用化改型与
  两级文件结构见其状态块与 demo-visual-inspection.md。

### 2.5 创作工作区与验证闭环

- 三个 lab（`staStyleLab/`、`tagStyleLab/`、`customToolLab/`，仓库根）：
  条目放 lab 目录 → `pnpm --filter aarc-core lab:<type>[:png]` headless
  校验（真实 prelude/epilogue + 真实校验器）→ 画廊 PNG 自证 →
  **demo 工作台**目检（同步脚本把 lab 资源注入 demo 体验环境的
  dataSource，方案见 diy-custom-tool/demo-visual-inspection.md）。
- 创作公共契约（交付物格式/输出纪律/公共坑）：见本文同目录的
  [authoring-common.md](authoring-common.md)。

### 2.6 staStyle / tagStyle 对称性

- 两科（车站样式/文字标签样式）的横向对比：渲染模型哪里同构、哪里
  有意不同（归属竞争、scope/spread、参数认领过滤、active 路径、未命中
  当帧渲染、性能层）及各差异的设计取舍，含 2026-12-07 对称性排查批次
  的修复记录——见本文同目录的
  [symmetry-sta-tag.md](symmetry-sta-tag.md)。

## 3. 阅读路径

- **脚本创作者**：先读 [authoring-common.md](authoring-common.md) → 再读
  对应类型的 `authoring/agent-brief.md`（任务契约）→ 按验证闭环迭代。
- **新扩展类型实现者**：diy-sta-style/README（总设计先例）→ sandbox.md
  （沙箱集成）→ diy-style-params（参数机制）→ 对照 diy-custom-tool
  README 的"与 staStyle 的本质差异"一节（被动扩展 vs 宿主驱动扩展）。
