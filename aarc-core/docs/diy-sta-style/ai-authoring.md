# AI 辅助样式创作：Agent 简报文档与快速预览工作流（设计）

> 2026-10-24。目标：让样式创作者借助 coding agent 快速产出可用的
> `register('staStyle', {...})` 脚本。需要两块基建：
> 1. **给 agent 看的简报文档**——告诉 agent 任务是什么、脚本契约是什么、怎么自我验证；
> 2. **快速预览工作流**——让创作者（和 agent）以最低成本看到脚本的实际渲染效果。
>
> 本文说明这两块如何实现。脚本的渲染机制本身见 [README.md](README.md)
> （第 3/4 节）与 [sandbox.md](sandbox.md)。

## 1. 现状盘点（可复用的零件）

- **API 单一事实来源**：
  - `src/models/cvs/staStyle/types.ts`——StaPointInfo / StaClusterInfo / StaLinkInfo /
    StaCanvas / StaPalette / StaMeta / ColorRef 的全部字段与语义注释；
  - `src/models/cvs/staStyle/validate.ts`——录制指令白名单校验（运行时口径）；
  - `src/models/cvs/staStyle/sandboxHost.ts`——沙箱 prelude/epilogue（脚本环境实际
    提供什么）、defer/none 归一语义、`recordStaStyleSamples()`（"脚本 + 样例输入 →
    录制结果"的可复用入口，会话抽象为 StaStyleSessionLike，可用假会话/eval 驱动）；
  - `src/models/cvs/staStyle/defaultStaStyle.ts`——默认行为参照（样式 defer 后落到什么）。
- **已有一次性 harness**：`temp/staStylesGen/`（未入库，`/temp` 已 gitignore）——
  `styles/*.js` 样式脚本 + `manifest.json`（name/description，description 写成
  "预期表现 + 验证点"的验收清单）+ `verify.cjs`（node 端模拟沙箱跑校验）+
  `build.cjs`（合并进 demo 数据源）。模式正确，但 verify.cjs **复刻**了
  prelude/validate 逻辑，已漂移：缺 fillText/strokeText/font/textAlign/textBaseline、
  palette 的 nameFont/lineWidth、meta.noStaName、曲线族（quadraticCurveTo 等 5 个）、
  drawImage/渐变/pattern（约束 5），且完全没有 drawLink 与链接场景。
- **真实编辑器预览路径**：demo 编辑器（`/Editor/demo`，aarc-web）加载 devSave，
  其数据源含 `/demoDataSource/staStyles.json`；样式合并进去后即可在样式链 UI
  选用，在真实存档中观察与站名/链接/淡化/FOB 的交互。
- **缩略图预览（资源头像）**：`avatar.ts` 的 `renderStaStyleAvatarBlob()`（上传资源时自动生成
  缩略图）——固定内置预览存档整帧渲染为正方形，与编辑弹窗预览/画廊页"资源头像"模式/
  lab `@avatar.png` 同一场景。
- **vitest 假会话 harness**：`sandboxStaStyle.test.ts` / `staStyleChain.test.ts`
  演示了 node 环境下用 `buildSandboxStyleCode + new Function` eval 脚本、
  StaCanvasRecorder 录制断言的完整做法（node 无 DOM 的坑见根 AGENTS.md）。

## 2. 给 coding agent 的简报文档

### 2.1 定位与位置

- 新建 `docs/diy-sta-style/authoring/agent-brief.md`：**单文件、自包含、面向
  "写一个样式脚本"任务**。README/sandbox.md 是设计与实施记录（长且含历史演变），
  不适合直接喂给 agent；brief 是提炼后的任务说明书。
- 根 `AGENTS.md` 加一句指路（"创作车站样式时先读
  aarc-core/docs/diy-sta-style/authoring/agent-brief.md"），让 agent 能被发现。

### 2.2 内容大纲

1. **任务定义**：产出一个 `.json` 条目文件（`code` 为脚本，同步顶层调用
   `register('staStyle', { id, displayName, drawPoint, drawCluster, drawLink?, meta? })`；
   附 name/description 与可选元数据，与 StaStyleResource 同构）；
   给出最小模板（与 StaStylesConfig.vue 的 newEntryTemplate 同源）。
2. **环境约束**：沙箱内运行，无 DOM/网络/异步/定时器；必须同步顶层 register；
   只能调 StaCanvas 白名单子集；数值必须有限；指令条数上限；
   **空录制 = 委托（defer），显式隐藏必须 return 'none' / ctx.drawNothing()**；
   录制按签名缓存，不要依赖"每帧都执行"；active（拖动中）单元由宿主兜底不调用脚本。
3. **输入数据速查**：StaPointInfo / StaClusterInfo / StaLinkInfo 的字段表
   （摘录最常用字段与单位/取值含义，标注"完整定义与惰性字段（tangent/nameNormal）
   见 types.ts"，**不复制全文**，避免漂移）。
4. **画笔与颜色**：StaPaint = 字符串 | ColorRef；line ref（淡化逐帧解析、clusterRule、
   atPt、side）与 palette ref 的区别；`color.base` 是签名时刻快照不随淡化更新；
   何时用哪个（要随淡化联动用 ref，要固定色用 base/字符串）。
5. **三槽与链接**：团的 carpet/body/core(/linkMark) 槽语义、槽级 defer/drawNothing；
   drawLink 可选、缺省全槽委托；样式链中下传/截断语义（README 4.4 一段摘要）。
6. **meta**：hitRadius/omitPadding/nameSize/noStaName；noStaName 配合自绘站名
   （palette.nameFont/nameSubFont 与宿主站名观感一致；StaFont 对象而非 CSS font
   字符串；无 measureText，用 textAlign/textBaseline 锚定）。
7. **迭代循环**：写文件 → 跑 lab 验证（3.1）→ （可选）看画廊页（3.2）→
   人类反馈 → 修改。明确告诉 agent "你的验证手段是什么、命令是什么"。
8. **输出纪律**：条目的 description 必须写成"预期表现 + 验证点"
   （沿用 temp/staStylesGen 的风格——这份描述同时是给人类检查者的验收清单）；
   样式要处理退化输入（无线路点、ill 团、active 帧、空 relatedLines）。
9. **常见坑清单**：从 README 4.1 约束、changelog 与根 AGENTS.md 提炼
   （如：调色板色用于挖空擦除时要理解 bg 语义；团级聚合与点级决议的差异；
   字体 fillText 的 StaFont 结构；不要返回除 'default'/'none' 外的值）。

### 2.3 防漂移策略

brief 只放"任务必需的摘要 + 指向源码单一事实来源的路径"。凡与运行时行为相关的
判定（白名单、校验、归一语义）一律**不在文档里复读实现细节**，而是让 agent 通过
3.1 的 lab 验证——lab 复用真实代码（见下），口径永远与运行时一致。

## 3. 快速预览工作流

分三层，由快到慢；前两层是新增基建，第三层固化现有做法。

### 3.1 Agent 侧即时验证：样式 lab（headless，秒级）

> 2026-10-24 已实施。命令：`pnpm --filter aarc-core lab:sta-style`
> （出画廊 PNG：`pnpm --filter aarc-core lab:sta-style:png`）。

已把 temp/staStylesGen/verify.cjs 的模式升级为**复用真实实现**的 lab：

- 形态：aarc-core 内 vitest lab（`src/tests/lab/staStyleLab.test.ts`），
  由环境变量 `STASTYLE_LAB_DIR=<样式目录>` 启用，未设置时整个 describe 跳过
  （不进常规测试运行）；`STASTYLE_LAB_PNG=1` 时额外渲染每样式的画廊 PNG
  （`<labDir>/gallery/<name>.png`，gitignore）。
- 实现（`src/tests/lab/staStyleLabDriver.ts`）：与 sandboxStaStyle.test.ts 相同的
  本地 eval 会话（真实 prelude/epilogue）→ 批量入口 drawPoints/drawClusters/
  drawLinks/styleMetas → 真实 `validateStaInstructions` / `validateStaMeta`。
  白名单/校验口径随源码演进，不会再漂移。错误逐场景收集（不 fail-fast）。
- **共享样例库**：`src/models/cvs/staStyle/samples.ts`（2026-10-24 已实施；
  放在 models 层而非 tests/helpers，因为 preview.ts 是生产代码，不能反向依赖
  测试目录）——合并 preview.ts 原固定样例与 verify.cjs 的 mock 思路并补齐
  链接场景，点/团/链接均为**命名场景**（lab 报错与画廊标注用），覆盖：
  - 点：dir / free / sta / size / active / 无线路 / 多线 / 支线(parent) / 锁定 /
    有切线 / 有站名(name/nameS/nameP)；
  - 团：普通 / ill 退化 / isFromLink（含 linkMark 槽）；
  - 链接：fat / thin / dot / dotCover / cluster、含 active 端点；
  - frame：普通 / transparentMode / exporting 对照（PNG 画廊画普通+透明两帧）。
  preview.ts 已从该库取样例（消灭了 preview 自带的第二份 mock）。
- 输出：每样式的指令计数（console）与逐场景校验/执行错误，任一失败即测试红、
  非零退出。
- PNG 画廊（`src/tests/lab/labGalleryPng.ts`）：`@napi-rs/canvas`（lab 专用
  devDependency，动态 import，仅出图时加载）；网格单元 = 点×12 / 团×3×2帧 /
  链接×6，defer 槽按宿主语义替换为 default 录制（所见=编辑器实际），none 画空，
  失败单元就地红字标注错误；CJK 字体按候选路径注册（macOS/Linux 常见路径，
  注册不上也能画非文字部分）。
- 可选增强（未做）：`expect/*.json` 指令快照断言（对指定 mock 单元的录制做快照
  对比），供 agent 自证"我画的就是我要的"。

### 3.2 人类侧快速目检：样式画廊页（浏览器，十秒级）

> 2026-10-24 已实施：`pnpm --filter aarc-web dev` 后访问 `http://127.0.0.1:5173/StaStyleLab`
> （仅 dev 构建注册路由；生产构建中该页 chunk 被完全剔除，无残留）。

dev-only 画廊页（aarc-web `src/pages/staStyleLab/StaStyleLab.vue`，`/StaStyleLab` 路由）：

- 把"目录里所有样式 × 3.1 共享样例库的全部场景"画成网格 canvas：点 12 场景、
  团 3 场景 × 普通/透明 2 帧、链接 6 场景；每格标注场景名（`pt:`/`cl:`/`lk:` 前缀）。
- 脚本经 `recordStaStyleSamples`（真实沙箱会话）跑，与运行时完全同路径；
  defer/单单元抛错由该方法按宿主语义替换为 default 录制（所见=编辑器实际）。
  为此 `recordStaStyleSamples` 已扩展可选 `links` 参数（`LinkSlotsRec` 导出）。
- 数据加载：`import.meta.glob('../../../../staStyleLab/...', { query: '?raw', eager: true })`
  （pnpm workspace 下 vite fs.allow 默认覆盖仓库根，无需额外配置）；
  `vite-plugin-full-reload` 监听 `../staStyleLab/**`，保存脚本文件 → 整页刷新重渲。
- 失败样式就地红字展示握手/校验错误信息，与 3.1 报错同口径；加载过程有进度计数。
- 不用既有缩略图（资源头像）路径直接复用的原因：画廊页要全场景网格而非单张正方形 blob；
  画廊页场景全，但二者共享同一份样例库（3.1）。
- **实战存档渲染模式**（2026-10-24 已实施）：画廊页可在"原子样例 / 实战存档"
  间切换。实战模式以真实存档**整帧渲染**（renderMainCvs 同路径，含线路/地形/站名/
  标签），每样式经 `createSandboxedStaStyle` 常驻会话驱动（逐样式置
  `config.staStyleChain = ['lab:'+file]`，录制到达经 onUpdate 重绘，随后 dispose）。
  存档来源：`staStyleLab/preview.save.json`（glob raw eager 加载，fullReload 已监听
  该目录，保存文件即整页刷新；用户的临时实验数据，已 gitignore）；**未放置该文件时
  不显示"实战存档"按钮**（持久化选择回退原子样例）。页面明示**存档勿过大**——每个
  样式都要整帧渲染一遍，本页用于关注局部效果。
  实现要点：装载走 normalizeSave → resetDerivedStores → ensureLinesOrdered →
  readConfigFromSave（跳过数据源/图标/存档内样式）；满画布伪块（blocksControl）
  关闭点/团/链接的视口剔除；visitorMode 跳过水印；suppressRenderedCallback 跳过
  undo/协作钩子；离开页面还原样式链/visitorMode/画布块。
- **lab 侧实战模式**（同日实施，agent 视觉回环的实战版）：preview.save.json 存在时
  lab 自动追加"实战存档"用例——`collectStaStyleScene()`（新模块
  `src/models/cvs/staStyle/sceneCollect.ts`：收集全图点/团/链接 + 与运行时同源的
  逐单元 paint resolver；为此 pointCvsWorker 导出 `createPointPaintResolver`、
  pointLinkCvsWorker 导出 `collectLinks`）→ `runStyleOnScene()` 本地会话批量驱动 →
  `renderLabScenePng()` 按真实坐标整幅回放为 `gallery/<name>@real.png`
  （线路底衬为简化画法：formal 折线 + 实际色，无转角弧/线型样式；回放层序与
  renderMainCvs 一致；单元错误以 default 兜底并叠加红色 ERR 标记）。

### 3.3 真实编辑器终检（分钟级）

- 沿用 build.cjs 思路：把样式按 manifest 合并进
  `aarc-web/public/demoDataSource/staStyles.json`（同名覆盖、幂等），打开
  `/Editor/demo` 在真实存档里用样式链选用，验证与站名渲染、链接、淡化、FOB、
  命中/拖拽的交互。
- 正式化为 package script（如 aarc-web 的 `stastyle:build`）；demo 数据源 json 与
  manifest 均入库，团队可复现。

### 3.4 目录固化

> 2026-10-24 已实施：temp/staStylesGen 已迁入仓库根 `staStyleLab/`（22 个
> 验证样式全部通过 lab）。2026-10-27 起条目固化为每样式一个 `styles/*.json`
> （{ name?, code, description?, summary?, copyrightOwner?, license?, caveats? }，
> 与 StaStyleResource 同构，取代 styles/*.js + manifest.json；存量 25 条已迁移）。

```
staStyleLab/
  styles/*.json       # 每样式一个完整条目 { name?, code, description?, summary?,
                      # copyrightOwner?, license?, caveats? }（与 StaStyleResource 同构；
                      # 2026-10-27 起取代 styles/*.js + manifest.json，创作完成即可整体复制走）
  preview.save.json   # 可选：实战渲染用存档（gitignore；勿过大，关注局部效果用）
  gallery/*.png       # lab:sta-style:png 产物（<name>.png 原子样例 / <name>@real.png 实战 / <name>@avatar.png 资源头像；gitignore）
  expect/*.json       # 可选：指令快照断言（3.1，未做）
```

完整流程：agent 写 `styles/x.json`（code + 验收清单 description + 可选元数据）→ 3.1
lab 验证通过（可同时出 PNG 自证）→ 创作者开画廊页目检 → 满意后 3.3 进 demo 终检 →
需要分享时走既有"上传为资源"路径（StaStylesConfig.vue 上传，avatar.ts 自动生成资源头像缩略图）。

## 4. 落地步骤（实施顺序）

1. ~~抽共享样例库~~（2026-10-24 已完成）：`src/models/cvs/staStyle/samples.ts`
   （点/团/链接/帧全场景 + 共享 paint 解析器），preview.ts 已改用它，缩略图样例
   取值与历史一致（既有缩略图语义不变）。
2. ~~样式 lab（3.1）~~（2026-10-24 已完成）：`src/tests/lab/`（driver + 测试入口
   + PNG 画廊渲染器）、`staStyleLab/` 目录入库（含迁移的 22 个验证样式）、
   aarc-core scripts `lab:sta-style` / `lab:sta-style:png`、
   `@napi-rs/canvas` devDependency、`/staStyleLab/gallery` gitignore。
3. ~~写 `authoring/agent-brief.md`~~（2026-10-24 已完成）：按第 2 节大纲成文，
   根 AGENTS.md "车站样式 lab"一节已加指路。
4. ~~画廊页（3.2）~~（2026-10-24 已完成）：aarc-web `/StaStyleLab`（dev-only），
   `recordStaStyleSamples` 扩展 links 参数（`LinkSlotsRec` 导出），
   vite-plugin-full-reload 监听 `../staStyleLab/**`。
5. build 脚本正式化（3.3）。
6. ~~实战存档渲染（3.2 扩展）~~（2026-10-24 已完成）：画廊页"实战存档"模式
   （renderMainCvs 整帧渲染 preview.save.json，文件缺失时隐藏该模式），lab 侧
   `sceneCollect.ts` + `runStyleOnScene` + `renderLabScenePng`（`<name>@real.png`），
   `/staStyleLab/preview.save.json` gitignore。
7. ~~资源头像~~（2026-10-25 已完成）：`avatar.ts`（固定内置预览存档
   `avatarPreview.save.json`，临时 pinia 收集场景、不占宿主全局 store；
   record/replay/draw/renderBlob 四入口，浏览器与 node lab 共用同一场景与回放路径）。
   上传缩略图与编辑弹窗预览改用之，preview.ts（固定样例版）随之删除；
   画廊页加"资源头像"模式（三模式之首），lab 加资源头像用例（`<name>@avatar.png`）。

## 5. 开放问题

- **agent 侧视觉回环**（2026-10-24 已有结论：可行，用 node 端 canvas 库）：
  回放链路（replayStaInstructions → CvsContext）只用标准 2D API（路径/rect/
  arc/文本/setLineDash/save/restore），`@napi-rs/canvas`（napi 预编译、零系统
  依赖、png/webp，推荐）或 `skia-canvas`（文字排版最佳）均可承载；lab 中把
  preview.ts 的 createElement/toBlob 胶水换成 node 库的 Canvas + encode 即可
  输出 PNG 回喂多模态 agent。注意三点：① 该库只进 aarc-core devDependencies、
  只被 lab/测试 import（models 层 import 会炸浏览器构建）；② 中文站名需显式
  注册 CJK 字体（如 GlobalFonts.registerFromPath）保证可复现；③ node 渲染是
  "样式画了什么"的近似（不含线路垫底/FOB/站名 worker/交互合成），定位为
  agent 自证回环，人类终检仍走 3.2/3.3。
- ~~画廊页是否需要"在真实 devSave 上渲染"模式（与 3.3 的差距主要在于真实数据与
  交互态）~~（2026-10-24 已解决：3.2 实战存档模式，数据源可替换为
  staStyleLab/preview.save.json；交互态终检仍走 3.3）。
- 样式链组合场景的 lab 覆盖（多样式接力/截断）是否需要纳入——目前链语义已由
  staStyleChain.test.ts 覆盖，创作侧多数情况单样式即可。
