# 自定义文字标签样式（tagStyle）：可行性分析与设计草案

> 状态：批次 A（行为不变拆分，§6 步骤 1）已落地（2026-10-28）：领域无关的
> 录制画布机制层下沉至 `src/models/cvs/recordCanvas/`（staStyle 侧保留别名转发，
> 消费方不变）；`textTagCvsWorker` 单条标签绘制逻辑逐行移植为内置 default 样式
> （`src/models/cvs/tagStyle/defaultTagStyle.ts`），worker 经 `getActiveTagStyle()`
> 分发。批次 B（签名缓存，§6 步骤 2）已落地（2026-10-29）：`tagStyle/collect.ts`
> （TagInfo 收集 + strip + `tagStamp` 签名：tag 外观字段 + forLine 烘焙上下文 +
> icon 上下文 + config 键 + 样式 id/recVersion）与 `tagStyle/recCache.ts`
> （per-tag 录制缓存；default 直画、active 最近录制 + pos 平移重放（2026-11
> 修订，原为当帧 default 兜底）、非 default
> 样式签名命中回放/未命中同步录制；'none'/'default'/空录制/抛错归一 defer/none
> 语义并缓存）。registry 新增 `setActiveTagStyleId` 过渡 API（批次 C 由
> config.tagStyleChain 链解析替代）。已知边界：缓存路径暂不登记
> textTagRectStore（rect 登记桥随批次 C 的 TagMeta.hitRect 落地）。
> 批次 C（沙箱接线，§6 步骤 3）已落地（2026-10-29）：`tagStyle/sandboxHost.ts`
> （prelude/epilogue `buildSandboxTagStyleCode` + `SandboxedTagStyle` 单管线宿主：
> 未命中当帧委托兜底 + microtask 合帧批量 invoke `tagStyleHost.drawTags`/
> `styleMetas` + in-flight 去重 + $unitError 单元降级 + 校验失败 errored 永久回退）、
> `tagStyle/validate.ts`（指令校验复用 recordCanvas 骨架 + line/lineText/palette
> 引用名单 + TagMeta 校验）、`tagStyle/chain.ts`（resolveTagStyleChain +
> 链式 meta 认领探针 peekTagClaim）、`config.tagStyleChain`（批次 B 的
> setActiveTagStyleId 过渡 API 已随链接入移除）、paintResolver 全量实现
> （ColorRef 逐帧解析，含开放问题 1 采纳的 lineText 语义）、rect 登记桥
> （回放路径：meta.hitRect 优先，缺省回退 default 公式经 measure-only 代理
> ctx 仅测量重测；none 显式隐藏时清除登记）。
> 批次 D（资源化，§6 步骤 4）已落地（2026-10-29）：`save.ts` 新增
> `TagStyleResource` 与 `save.tagStyles`、DataSource.type 增 `'tagStyles'`
> （与 staStyles 同走 256KB 脚本字节上限，`fetchDataSource` 的 isStaStyle
> 参数更名为 isStyleScript）；`tagStyle/registry.ts` 增派生 key
> `tagStyleRegistryKeyOf`（`res:{条目id}`）；`tagStyle/sandboxHost.ts` 增
> `recordTagStyleSamples` 一次性样例录制（单单元抛错归一 defer 标记——
> defaultTagStyle 依赖 raw 逃生门无法离线录制，defer/none 由回放方处理）；
> `tagStyle/avatar.ts`（固定合成样例场景 256² 资源头像：单条 forLine 线路
> 标签居中，临时 pinia 默认 palette + 样例宿主合成存档，回放 defer→executor
> 画 default、none→跳过）；
> `stores/tagStyleStore.ts` 加载器（对齐 staStyleStore）并接线
> resetterStore.relaunchDerivedStores / editorSession 三处 /
> collabStore 协作 id 扫描 / opSummary 文案；`save/tagStyleResourceOps.ts`
> 上传 ops（UserFileResourceUploader.type 联合扩 `'tagStyle'`）；
> 设置面板 `TagStylesConfig.vue`（链编辑 + 条目管理 + 头像预览 + 上传/收藏，
> 注册进 Configs.vue）与 DataSourcesConfig 的 tagStyles 类型；
> web 薄壳（userFileTypeOptions / App.vue 上传映射 / UserFileFavorites 过滤）
> 与后端 `UserFileType.TagStyle = 4`（apiGenerated.ts 已重新生成）。
> 测试：`src/tests/unit/tagStyleStore.test.ts` 6 例（真实 prelude/epilogue
> 本地会话）+ tagStyleSandbox.test.ts 增批次 D 录制用例 5 例。
> 批次 E（lab/画廊/写作文档，§6 步骤 5）已落地（2026-10-29）：
> `tagStyle/samples.ts` 共享样例库（15 命名场景 × normal/exporting 两帧 +
> 固定 palette/线路色 + defer 兜底 `drawTagSampleFallback`）；
> `src/tests/lab/tagStyleLab*`（lab 驱动：OffscreenCanvas 垫片 +
> localSessionFactory 真实 prelude/epilogue + 全场景录制校验 + 画廊/头像/
> 实战存档 PNG），由 `TAGSTYLE_LAB_DIR` 环境变量驱动（未设置自动 skip），
> package.json 增 `lab:tag-style(:png)`；仓库根 `tagStyleLab/` 创作工作区
> （styles/*.json 与 TagStyleResource 同构，gallery/preview.save.json 已
> gitignore）；web 画廊页 `pages/tagStyleLab/TagStyleLab.vue`（dev-only 路由
> `/#/TagStyleLab`，资源头像/原子样例/实战存档三模式，与 staStyleLab 页同构）；
> 写作文档 `docs/diy-tag-style/authoring/agent-brief.md`。
> 批次 G（线路/线路组级样式链级联）已落地（2026-11-29）：仿
> docs/diy-sta-style/leveled-chains.md 的多粒度级联搬到标签样式，差异与
> 范围见本文 §7；新增 `tagStyle/cascade.ts`（归属解析/级联拼接/参数分层
> 预合并/memo）、`tagStyle/cascadeDescribe.ts`（级联预览纯函数 + 参数
> 声明并集/fallback）、共享组件 `TagStyleChainEditor.vue`/
> `TagStyleCascadePreview.vue`，接入 LineOptions/LineGroupConfig（含默认
> 分组）；线/组级参数编辑复用泛化 `field` prop 后的 `StaStyleUnitParamsEditor`；
> `tagStyleLeveledChain.test.ts` 18 例。
> 目标读者：后续实现该功能的开发者。
> 前置阅读：[../diy/README.md](../diy/README.md)（四类扩展的公共机制总览）、
> [../diy-sta-style/README.md](../diy-sta-style/README.md)（渲染解耦总设计）、
> [../diy-sta-style/sandbox.md](../diy-sta-style/sandbox.md)（沙箱集成）。
> 样式参数（style params，2026-11-02 落地，tagStyle 同享）见
> [../diy-style-params/README.md](../diy-style-params/README.md)，作者契约见
> [authoring/agent-brief.md](authoring/agent-brief.md) §8。
> 本文不复读 staStyle 文档已确立的机制（录制回放、defer/none、样式链、ColorRef 逐帧解析等），
> 只分析"把同一架构搬到 textTag"时的差异、复用面与新增工作。

## 1. 目标与约束

让 textTag（文字标签，含 forId 线路标签）支持用户用 JS 自定义绘制方式，
以与 staStyle 相同的约定在 `@aurouscia/sandbox-runner` 沙箱中运行：
脚本同步顶层 `register('tagStyle', {...})`，产出录制指令，宿主回放。

从 staStyle 继承的硬约束：

1. 沙箱只支持结构化克隆通信，ctx 不可传入 → 必须是"录制纯数据绘制计划 + 宿主回放"。
2. `renderMainCvs` 全程同步（undo 压栈、协作 op 捕获在渲染后同步执行）→
   沙箱交互只能发生在"签名变化时"，回放必须同步。
3. 回放目标是 `CvsContext`（svgcanvas 兼容 SVG 导出）→ 假 ctx 能力集 =
   staStyle 已落地的 StaCanvas 子集。
4. 第一阶段接入不得改变默认渲染行为：default 样式 = 现有 `textTagCvsWorker` 逻辑的逐行移植。

## 2. 现状：textTag 渲染数据流（与 staStyle 的关键差异）

代码：`src/models/cvs/workers/textTagCvsWorker.ts`（449 行）。

### 2.1 渲染流程

`renderAllTextTags(ctx, filter: 'sunken'|'notSunken')`：按 `t.sunken` 过滤、
组内按 `zIndex` 稳定排序后逐条 `renderOneTextTag`。三个渲染分支：

| 分支 | 条件 | 颜色决议 | 特点 |
|------|------|----------|------|
| forId + common 线 | `t.forId` 且线路 type=common | `lineStateStore.getLineTagActualColor`；淡化时文字强制白色，否则 `line.tagTextColor ?? colorProcInvBinary.convert(color)` | 底色块 + 描边 quad + 文字；支持 dropCap |
| forId + terrain 线 | 同上但 terrain | `colorProcTerrainTag.convert` | 无底块 |
| 普通标签 | 无 forId | `textOp.color \|\| config.textTagFontColorHex` | icon + 文本 + carpet 白边 + `angle` 旋转 |

### 2.2 与 staStyle 渲染现状的三个结构性差异

**差异一：textTag 目前没有任何签名缓存**。point/cluster/link worker 在 staStyle
改造前就有 `signatureChanged`/`clusterPolyCache` 可挂录制；`textTagCvsWorker` 是
**每帧全量同步直绘**（剔除仅靠 cvs block 裁剪）。tagStyle 需要**新建** per-tag
签名 + 录制缓存基础设施（这是本功能最大的新增工作量，见 §4.3）。

**差异二：渲染依赖同步 measure**。普通标签的 icon/文本对齐、carpet 白边、rect 登记
都依赖 `drawText`（`src/utils/drawUtils/drawText.ts`）的 measure 结果。
StaCanvas 子集刻意不含 `measureText`——沙箱内脚本如需实测文本尺寸，参照
agent-brief 的既有方案：`new OffscreenCanvas(8,8).getContext('2d').measureText`
（iframe 沙箱内可用；lab 的 node 端已由 @napi-rs/canvas 垫好）。**但宿主侧补登记
rect（见差异三）不能依赖脚本自测**——脚本返回值不可信，见 §3.3。

**差异三：渲染有副作用契约——rect 登记**。每条 tag 渲染后必须
`textTagRectStore.setTextTagRect(id, rect, pos, angle)`；命中测试
（`onDetectStore.onTextTag`）、框选（`selectionStore`）全部消费该 store，
`seq` 单调序决定"点中最上层"。沙箱样式接管绘制后，宿主必须在回放路径上
继续完成登记，否则点击/框选静默失效。这是 tagStyle 特有的、staStyle 没有的契约
（staStyle 的对应物是 meta 的 hitRadius/omitPadding，纯声明式）。

### 2.3 其他必须保住的协议

- **两趟渲染**：sunken 一趟在"地形 body 之后、线路之前"（`mainCvsDispatcher.ts:138`），
  notSunken 一趟在"站名之后、水印之前"（`:167`）。样式化后仍按 `t.sunken` 分两趟；
  录制与 sunken 无关（sunken 进签名或干脆不在签名内、回放位置由宿主按 tag 决定）。
- **组内 zIndex 稳定排序**必须在回放顺序上保留。
- **active 画布**：`activeCvsDispatcher.ts:140-148` 重画激活标签（含所属线路全部标签），
  `strokeRect=true` 时叠加黑框 + 锚点十字。**装饰框留在宿主侧**；active 内容的
  兜底自 2026-11 修订起不再是 default——取该标签最近一份录制按 pos 平移重放
  （`recCache.renderActiveWithStyle`：不重录、不读写签名缓存；rect 以
  meta.hitRect 口径随 pos 登记，黑框套同一四边形；无缓存/委托时回退
  default + 装饰，显式 none 只画锚点十字）；样式只收到 `active: boolean`
  输入（编辑器内 active 路径恒为 false，契约不变）。
- **SVG 导出**复用同一渲染管线（`renderMainCvsToSvgBlob`），回放只走 CvsContext 即天然兼容。

## 3. API 设计草案

### 3.1 输入面：TagInfo

单元类型只有一种（无团/链接对应物），远比 StaPointInfo 浅：

```ts
interface TagInfo {
    id: number
    pos: Coord
    active: boolean
    // tag 本体字段快照（进签名）：text/textS、textOp/textSOp、padding、textAlign、
    // width、anchorX/anchorY、dropCap/dropCapLength、angle、opacity、
    // carpet/carpetWidth/carpetOpacity、sunken、zIndex
    ...
    forLine?: {                    // forId 解析后的线路上下文（无 forId 时缺省）
        lineId: number
        lineType: LineType         // common / terrain 分支判定
        color: { base: string; ref: ColorRef }   // 见 §3.2
        downplayed: boolean        // 决定"文字强制白色"——见 §3.2 的讨论
    }
    icon?: {                       // t.icon 解析后
        iconId: number
        width: number              // TextTagIcon.width（缺省 50）
        // 注意：不直接给图片——见 §3.4 图标方案
    }
    cvsSize?: [number, number]     // 对齐 StaPointInfo.cvsSize（2026-10-28 增补）
}
```

frame 上下文：`exporting` + palette（`bg`、`textTagFont*` 相关 config 键、
`lineWidth` 等——沿用 staStyle 的"现状用到的颜色全部经 palette 传入"原则）。

### 3.2 颜色与淡化：ColorRef 的简化版

tag 的线路上下文最多一条线（`forId`），没有 span 侧/clusterRule 聚合问题，
因此 ColorRef 可砍掉 `side`/`atPt`/`clusterRule`，只留：

```ts
type TagColorRef = { $colorRef: 'line', lineId: number }
                 | { $colorRef: 'palette', key: TagPaletteKey }
```

回放器每帧按 `getLineTagActualColor` 语义解析（含淡化）。
**开放问题 1**：现状"淡化时文字强制白色"是 worker 内的硬编码分支
（`textTagCvsWorker.ts:72-75`），移植为 default 样式行为后，自定义样式是否需要
等效能力？两个选项：(a) 把 `downplayed: boolean` 作为烘焙值进 info（进签名，
淡化状态变化触发重录——动画导出逐帧变时间会打爆沙箱，**不可取**）；
(b) 提供 `{ $colorRef: 'lineText', lineId }` 语义引用（回放器解析 =
"淡化→白，否则 tagTextColor/反色"），录制不冻结。**建议 (b)**，与 staStyle
"淡化走引用不走烘焙"约束同构。

### 3.3 输出面：录制 + TagMeta

```ts
interface TagStyle {
    id: string
    displayName: string
    drawTag(info: TagInfo, ctx: TagCanvas, frame: TagRenderFrameContext): void
    meta?(info: TagInfo): TagMeta
}

interface TagMeta {
    hitRect?: { w: number; h: number }   // 以 pos 为锚的命中矩形（配合 anchor/angle
                                         // 由宿主折算）；缺省 = 宿主按 default 公式重测
    hitQuad?: [Coord, Coord, Coord, Coord] // 最终轮廓四点（相对 pos，2026-12-08）：
                                         // 宿主仅加 pos、不按 angle 折算，优先于 hitRect
    omitPadding?: number                 // 视口剔除外扩（现状无剔除，属新增能力，可选）
}
```

**rect 登记的信任问题**：`hitRect` 来自沙箱，不可信但后果有限（最坏是点不中/
误命中，不污染画面）；校验器限有限数值与上限即可。`seq` 与渲染顺序由宿主维护，
不进沙箱。default 样式路径（执行适配器直画）沿用现状 measure 后登记，
两条路径的登记语义必须一致。

**委托语义照搬**：空录制 / `return 'default'` / `ctx.deferToDefault()` = 委托链中
下一个；`return 'none'` / `ctx.drawNothing()` = 显式隐藏并截断链。单槽变体不需要
（tag 无三槽协议）。

### 3.4 图标：最大的开放设计点（开放问题 2）

`TextTagIcon` 只存 URL（`save.ts:272-277`），`iconStore` 异步加载为
`HTMLImageElement`——**两样都进不了沙箱**。三个候选方案：

| 方案 | 做法 | 代价 |
|------|------|------|
| A. 宿主代画 | icon 绘制不交给样式：样式只控制文本部分，宿主在回放前后按现状画 icon | 样式能力受限（不能改 icon 位置/大小/混排），但实现最简、行为最稳 |
| B. data URL 化 | 宿主加载 icon 后转成 data URL 注入 info（或经 palette 类通道），样式用 StaCanvas 已有的 `drawImage(dataUrl,...)` 走 imgCache 管线 | 与 staStyle 图片方案完全同构；需要 iconStore→dataURL 的转换层（SVG 需栅格化或直接传 svg data URL），data URL 进签名会撑大 stamp——应改为"iconId+宽度进签名，dataURL 走旁路缓存查找" |
| C. 句柄引用 | 录制收 `{ $iconRef: iconId }`，回放器查 iconStore 取已解码 img 画 | 最省传输，复用 iconStore 现有缓存/失败态；回放器需新增 drawImage 的 iconRef 分支（svgcanvas 的 image 嵌入已支持） |

**建议 C**（传输最小、复用现有加载管线与"未就绪跳过+重绘补回"语义），
B 作为脚本内嵌自有图标的既有能力自然保留（drawImage data URL 已可用）。
A 作为第一期降级方案始终成立（样式不画 icon 时宿主按现状补画）。

### 3.5 渲染时序与签名缓存（新建）

```
tag 签名变化 ──→ 宿主收集 TagInfo
        ┌────────┴────────┐
        ▼                 ▼
   内置 default        沙箱样式：批量 invoke（全量或差量 tag 一次往返）
   执行适配器直画           │
        └────────┬────────┘
                 ▼
        per-tag 录制缓存（新建，对标 cluster 的 polysCache[].rec）
                 │
每帧渲染 ──→ 按 sunken 分两趟、趟内 zIndex 排序
             → 回放（save/restore 包裹）→ 登记 textTagRectStore
```

签名输入（变化才重录）：tag 全部外观字段（见 §3.1）、相关 config 键、
`forLine.lineId`（颜色本体走引用不进签名，但"绑了哪条线/线型分支"进签名）、
`icon.iconId + width`、active 不进签名（当帧取最近录制 + pos 平移重放，
不重录、不积累录制请求）、`exporting`、样式链内容 + `recVersion`。

性能注记：textTag 数量通常远少于控制点，且现状就是每帧全量直绘无缓存——
即使第一版签名缓存做得保守（指纹粗一点、重录频一点），也不会比现状差。

## 4. 复用盘点

staStyle 实现（`src/models/cvs/staStyle/`，约 3600 行）按可复用度分三类。

### 4.1 可原样复用（领域无关，建议抽公共模块或整文件复制改前缀）

| 组件 | 位置 | 说明 |
|------|------|------|
| 录制/回放/执行三适配器 | `adapters.ts`（448 行） | `StaCanvasRecorder`/`StaCanvasExecutor`/`replayStaInstructions`/`playStaInstructions`/`noopStaCanvas` 逻辑无车站概念，仅类型名带 Sta 前缀。TagCanvas = StaCanvas 改名（或直接把 StaCanvas 泛化为共享类型） |
| 指令集与校验骨架 | `types.ts` 的 `StaInstruction` 全集 + `validate.ts`（295 行） | 白名单表、有限数值校验、指令上限、defer/none 唯一性全部通用；palette key 名单按 tag 重定 |
| 渐变/pattern 句柄机制 | `types.ts` + `adapters.ts` | `$gradientRef`/`$patternRef` 录制-重建机制原样可用 |
| 图片缓存 | `imgCache.ts`（76 行） | data URL 异步解码 + `onStaImageReady` bump recVersion，完全通用（iconRef 方案下另需 iconStore 桥，见 §3.4-C） |
| 沙箱宿主骨架 | `sandboxHost.ts`（963 行） | prelude 的 `__mkStaCanvas` 录制画布、缓存/stamp/microtask 合帧/in-flight 去重/errored 降级/meta 缓存全部通用；SandboxedStaStyle 可砍掉团/链接两条管线（约 2/3 代码），只留 drawTags 一条 |
| 注册表与链机制 | `registry.ts`（49 行）+ `chain.ts`（144 行） | `resolveStaStyleChain` 逻辑原样可搬；`getActiveTagStyle()` 换读 `config.tagStyleChain` |
| 资源加载器模式 | `src/models/stores/staStyleStore.ts`（127 行） | 快照比对、串行 ensure、逐条 errored、`setSessionFactory` 测试注入 |
| 头像生成流程 | `avatar.ts`（149 行） | 临时 pinia 收集 + 一次性录制 + contain 回放成 webp |
| lab 三件套 | `src/tests/lab/staStyleLab*` + `labGalleryPng.ts` | env 门控、本地 eval 会话跑真实 prelude/epilogue、@napi-rs/canvas 垫片 |
| 沙箱基础设施 | `@aurouscia/sandbox-runner` | 常驻会话/按路径超时/错误存活均已就绪（见 sandbox.md §5.4），零改动 |

**建议**：第一步骤先做"领域无关层下沉"——把 adapters/imgCache/指令集/校验骨架
从 `staStyle/` 抽到 `cvs/sandboxCanvas/`（或类似命名）共享目录，staStyle 改为引用，
tagStyle 直接复用。避免两份 448 行的复制漂移。
**（2026-10-28 批次 A 已实施：实际落点为 `src/models/cvs/recordCanvas/`
（types/adapters/imgCache/validate 四件），机制层按 `TPaint` 泛型化，
staStyle/ 下同名文件保留 StaXxx 别名转发，既有消费方与测试零改动。）**

### 4.2 需参数化复制（改名字与配置点，逻辑照搬）

- 沙箱协议字符串：服务名 `'staStyle'`→`'tagStyle'`、宿主入口 `'staStyleHost'`→
  `'tagStyleHost'`、批量入口方法集收敛为 `drawTags`/`styleMeta`/`styleMetas`、
  epilogue 必需方法断言改为只要求 `drawTag`。
- `config.tagStyleChain: string[]`（config.ts 新增 + 存档升级；消费方为
  chain 的 getActive 与设置 UI）。
- `TagStyleResource`（对标 `save.ts:284` 的 `StaStyleResource`）+ `save.tagStyles`
  + 数据源枚举 `'tagStyles'`（diff/协作自动跟随，无需改 AARC.Diff）。
- 资源上传 ops（对标 `staStyleResourceOps.ts`）；web 薄壳
  （`userFileTypeOptions.ts`、`App.vue` type 映射）；后端 `UserFileType` 加枚举值。
- 设置面板（对标 `StaStylesConfig.vue` 的链编辑 + 弹窗 + 头像预览）。
- 样例库与预览存档（对标 `samples.ts`/`avatarPreview.save.json`）。
- worker 接线：`textTagCvsWorker.renderOneTextTag` 改为经 `getActiveTagStyle()`
  分发——参照 pointCvsWorker 的直调模式（无三槽，比 cluster/link 简单），
  active 画布路径（activeCvsDispatcher 调同一函数）自动跟随。

### 4.3 必须新写（领域特定）

1. **per-tag 签名 + 录制缓存**（最大新增项，见 §2.2 差异一与 §3.5）：
   textTag worker 无任何现成缓存可挂。需定义 tag 签名（外观字段 + config 键 +
   forLine 上下文 + icon id/width + exporting + 样式链 + recVersion），
   以及缓存失效策略。
2. **`TagInfo` 收集器**（对标 `collect.ts`，但浅得多：无切线/团轮廓/邻点）。
3. **`defaultTagStyle.ts`**：现有 `renderOneTextTag` 三分支逐行移植，
   是"行为不变"的验证基准，也是样式链的链尾兜底。
4. **TagColorRef 解析器**（§3.2）：`getLineTagActualColor` + 建议新增的
   `'lineText'` 语义（淡化→白）的逐帧解析；远比团级 resolver 简单（单线、无聚合）。
5. **rect 登记桥**（§2.2 差异三）：回放路径上的 `textTagRectStore` 登记，
   default 路径用 measure 结果、自定义路径用 `meta.hitRect`（缺省回退 default 重测）。
6. **iconRef 回放分支**（若采纳 §3.4-C）。
7. tag 版 lab 目录（`tagStyleLab/`）与画廊页（如需；可先复用 staStyleLab 画廊页骨架）。

## 5. 开放问题清单（实现前需拍板）

1. **淡化文字色的引用语义**（§3.2）：是否新增 `{ $colorRef: 'lineText' }`？
   （建议：是。）
2. **图标方案**（§3.4）：A 宿主代画 / B data URL / C iconRef 句柄。
   （建议：C + A 兜底。）
3. **签名粒度**：tag 外观字段全量进签名，还是只进"样式可能消费的"字段？
   staStyle 的教训是签名必须覆盖沙箱样式实际消费的全部输入，否则过期不重录——
   建议宁全勿缺（tag 数量少，签名成本低）。
4. **普通标签的颜色来源**：`textOp.color` 是烘焙值（用户显式配置），
   不存在淡化问题；但 forId 标签的 config 键决议链（`textTagForLine.*`）较长，
   palette 传哪些键需要照 `renderForCommonLine` 的消费清单逐一对账。
5. **hitRect 与 angle 的交互**：tag 可旋转，命中矩形需随 `angle` 折算——
   meta 声明的是未旋转矩形，宿主折算，还是要求样式声明已旋转 quad？
   （建议前者，与 `setTextTagRect(id, rect, pos, angle)` 现有签名对齐。）
   **（2026-12-08 已双轨落地：hitRect 维持宿主折算；另增 `hitQuad` 四点
   最终轮廓，非常规旋转/形状由样式自传递，见 docs/diy/record-transform.md
   §2.4。）**
6. **是否需要 `drawTag` 之外的第二入口**：forId 线路标签与普通标签差异较大，
   是一个入口内分支（info.forLine 有无）还是两个方法？
   （建议单入口 + info 分支，与 drawPoint 的 sta/plain 同构。）
7. **staName 与 textTag 的边界**：`staNameCvsWorker` 已被 staStyle meta 部分接管；
   tagStyle 不应触碰站名管线。两体系并存时文档需写明各自管辖范围。

## 6. 实施步骤建议（对标 staStyle changelog 的批次节奏）

1. **批次 A（行为不变拆分）**：抽公共沙箱画布层（§4.1 建议）；`textTagCvsWorker`
   渲染逻辑移植为 `defaultTagStyle`（执行适配器直画），现有测试全绿；
   rect 登记语义不变。**（2026-10-28 已实施**：共享层 `cvs/recordCanvas/`；
   `tagStyle/` 下 types/defaultTagStyle/registry/paintResolver 四件；
   worker 保留两趟渲染协议与 zIndex 排序，`renderOneTextTag` 改为经
   `getActiveTagStyle()` + `RecCanvasExecutor` 分发；aarc-core 全量单测 1370 例、
   core/web type-check 全绿。特征测试 `src/tests/unit/cvs/tagStyleRender.test.ts`
   （20 例，对标 staStyle 拆分时的 staStyleRender.test.ts，见 fb9798d0）以录制
   CvsContext 调用序列锁定拆分前行为：普通标签配置/覆盖/carpet/opacity/angle、
   forId 三分支（含淡化/dropCap/terrain）、active 装饰、两趟渲染与 rect 登记；
   已知缺口为 icon 已加载路径（node 环境无法加载图片，移植为逐行复制风险可控）。
   default 样式因文本测量/rotateAround/icon 图片超出
   子集，经 executor 新增的 `raw` 逃生门直用底层 CvsContext——该门仅供宿主
   可信样式，沙箱不可见。**）**
2. **批次 B（签名缓存）**：新建 per-tag 签名 + 录制缓存，default 路径仍直画，
   缓存层仅对沙箱样式启用。**（2026-10-29 已实施**：`tagStyle/collect.ts`
   （collectTagInfo/stripTagInfo/tagStamp）+ `tagStyle/recCache.ts`
   （renderTagWithStyle 分发 + 缓存）；registry 增 `setActiveTagStyleId` 过渡
   API；TagInfo 扩展 forLine/icon 上下文，`drawTag` 增 `'default'|'none'`
   返回委托语义；行为测试 `src/tests/unit/cvs/tagStyleRecCache.test.ts`
   13 例。缓存路径的 rect 登记桥留待批次 C。**）**
3. **批次 C（沙箱接线）**：`buildSandboxTagStyleCode`（prelude/epilogue）+
   `SandboxedTagStyle` + 校验器 + errored 降级；`config.tagStyleChain`。
   **（2026-10-29 已实施**：另含 paintResolver 的 ColorRef 逐帧解析（采纳
   开放问题 1 的 lineText 引用语义）、TagMeta.hitRect 与回放路径 rect 登记桥
   （缺省回退 default 公式 measure-only 重测）；行为测试
   `src/tests/unit/cvs/tagStyleSandbox.test.ts` 17 例（假会话注入，覆盖握手/
   全流程/单元错误/errored/none/defer 链传递/rect 登记/ColorRef/palette 与
   exporting 帧标志）。批次 B 的 setActiveTagStyleId 过渡 API 已由
   config.tagStyleChain + chain.ts 替代。**）**
4. **批次 D（资源化）**：TagStyleResource + 加载器 + 上传 ops + 设置面板 + web 薄壳。
   **（2026-10-29 已实施**：范围见文首状态注记；与 staStyle 的关键差异是
   defaultTagStyle 依赖 executor raw 逃生门（文本测量/rotateAround/icon），
   无法离线录制，故 `recordTagStyleSamples` 把单单元抛错/defer 保留为 defer
   标记，头像回放时用真实 ctx 当帧画 default、none 跳过；头像场景为固定合成
   样例——单条 forLine 线路标签（text 1号线 / textS Line 1 / forId 1）居中
   于正方形画面，forLine 颜色引用解析与 defer 兜底依赖 samples.ts 的样例宿主
   合成存档（线路 1 普通蓝），而非 staStyle 的内置预览存档整帧。**）**
5. **批次 E（ tooling ）**：lab 目录 + 画廊页 + agent-brief 写作文档。
   **（2026-10-29 已实施**：范围见文首状态注记。与 staStyle 的差异：
   样例库单管线（无点/团/链接分组），场景含 forLine 五分支（common/text/
   terrain/downplayed/textColor）与 icon-pending/active；defer 兜底经
   `drawTagSampleFallback`（临时 pinia 样例宿主 + executor 当帧画 default）；
   画廊页原子样例网格为 15 场景 × normal/exporting 两帧。**）**
6. **批次 F（导出预热修复）**：修复"编辑器内正常、导出回退内置样式"
   （2026-11-20，与 staStyle 2026-10-31 `71401245` 同因同解）：`exporting` 进
   tagStamp 签名 → 导出帧相对编辑器缓存全部 miss → 同步导出渲染拿到 defer 兜底
   （内置样式）。补 `SandboxedTagStyle.whenRecordingsSettled`（排空等待原语）、
   chain.ts `getSandboxedTagStylesInChain`（生效链沙箱样式集合；tag 只有全局链，
   无 staStyle 的级联并集——**2026-11-29 批次 G 起改为各级链并集，见 §7**）、`mainCvsDispatcher.prepareTagStylesForExport`
   （弃用画布预热渲染 + 等排空，零开销直返条件同 sta 版），接入位图/SVG 两条
   导出路径；测试 `tagStyleSandbox.test.ts` 增 5 例（含 exporting 签名失效→
   settle 后命中、errored 放行不悬挂、链收集）。

## 7. 级联：线路/线路组级标签样式链（批次 G，2026-11-29 落地）

> 动机：此前 `config.tagStyleChain` 只有存档级全局一条（§6 批次 F 注记
> "tag 只有全局链"），无法按线路/线路组差异化标签渲染。本批次仿
> [../diy-sta-style/leveled-chains.md](../diy-sta-style/leveled-chains.md)
> 把多粒度级联搬到标签样式，但按标签侧的结构性差异做了有意简化。

### 7.1 级联结构

```
本标签链 → forId 归属线路链 → 归属线路组链（含默认分组）→ 全局链(config) → 内置 default
```

- **仅 forId 标签参与线/组级级联**：`TextTag.forId` 存的是**线路 id**
  （`collect.ts` 的 forLine 上下文由此构建），归属线路直接解析——无"点
  属于多条线路"的归属竞争，**不需要 staStylePriority**；无 forId 的独立
  标签只走本标签链 + 全局链。
- **支线跟随主线**：forId 指向支线（`parent` 非空）时按族主线参与级联
  （链与组都取主线的），支线自己的 `tagStyleChain` 不生效——与车站样式
  "支线链不生效"同口径。本标签链不受此规则影响（直接作用于标签本身）。
- **组级归属**：线路 `group` 字段 → `save.lineGroups`；未指派组 → 默认分组
  （`config.lineGroupDefault.tagStyleChain`，duck 包装复用组级管线，与
  staStyle 的默认分组同机制）；悬空 group（组不存在）不贡献组级。
- **无 scope/传染**：标签渲染单元只有"单条标签"一种，样式链协议本无
  单元类别作用域与 spread 概念，链条目只有顺序。
- **标签级链**（2026-12-07 落地，原 v1 留待真实需求）：`TextTag.tagStyleChain`，
  四级级联中最高优先；无归属解析，直接取标签自己的链。标签侧仍无点级链
  概念（那是 staStyle 的 ControlPoint.staStyle）。

### 7.2 实现要点

- 数据模型：`Line.tagStyleChain` / `LineGroup.tagStyleChain`（save.ts）、
  `DefaultLineGroupStyle.tagStyleChain`（config.ts）——全可选，零迁移；
  键控数组元素内部的新数组走 AARC.Diff keyed obj replace，**无需**
  SaveDiffService 注册；仅 `config.lineGroupDefault.tagStyleChain` 按
  config 嵌套数组惯例注册 LongArrayConfig（`SaveDiffService.cs`
  CreateOptions + Diff.Test 两例补测）。
- 决议核心 `tagStyle/cascade.ts`：条目 `{ key, style, level, position }`
  （level：标签 4 > 线 3 > 组 2 > 全局 1），跨级按 key 去重（同 key 只留最高级），
  未注册 id 截断本级（级联继续）；显式 `'default'` 为**级联截断符**
  （2026-12-08，`resolveTagStyleList` 返回 `{ entries, cut }`，级联循环见 cut
  即停——"本单元回落内置默认样式"的表达方式，链编辑器提供"默认样式（不再沿用
  下级）"选项；级联预览对应标注 cutsBelow/cutOff/ignored，
  `tagStyleLeveledParamDecls` 同样不再纳入更低层）；拼接后统一走既有
  wiring/defer/none 机制（`rewireTagStyleEntries` 只接沙箱实例的 deferTarget，
  无 scope 壳）。
- 渲染接线：`recCache.renderTagWithStyle` 与 textTagCvsWorker 的视口剔除
  判定改经 `getTagStyleForTag(t)`（逐标签级联 + 接线，WeakMap memo，
  引用元组自校验失效——标签数量级小，无 staStyle 的帧级签名短路必要）；
  undo/协作经 resetterStore 挂 `clearTagCascadeMemo()`。
- 导出预热：`getSandboxedTagStylesInChain` 改为全局 ∪ 标签/线/组/默认分组链
  的沙箱样式并集（超集语义，不重演链解析终止）。
- 参数分层（2026-11-29 追加，仿 staStyle 批次 A2）：`Line.tagStyleParams` /
  `LineGroup.tagStyleParams` / `DefaultLineGroupStyle.tagStyleParams`，
  决议顺序 **标签 ?? 线 ?? 组 ?? 全局 ?? 声明默认**（预合并为单元值表；
  链与参数正交——不设链的线路/组设参数同样生效；刻意不做 memo，参数编辑器
  的原地改值当帧可见）。**2026-12-09 修复**：预合并移至 `tagStyle/owner.ts`
  并由 `collectTagInfo` 写入 `info.styleParams`（对标 StaPointInfo.styleParams），
  外层签名与沙箱内部决议/发给脚本的 params 共用同一份合并值——此前仅外层
  签名可见合并值，沙箱脚本实际只收标签级原始覆盖，线/组级参数对其不可达。
  线/组级编辑入口复用泛化后的 `StaStyleUnitParamsEditor`（`field` prop），
  fallback 展示"跟随上级/跟随全局"；TextTagOptions 的标签级 fallback 同步
  升级为分层决议。无 staStyle 的"参数跟随认领"过滤（标签链无 scope 概念）。
- UI：线路设置（LineOptions）、线路组设置（LineGroupConfig，含默认分组）
  与标签设置（TextTagOptions，2026-12-07 标签级链）各增"标签样式"区块——
  `TagStyleChainEditor`（比 staStyle 版少 scope/spread 开关）+
  `TagStyleCascadePreview`（比 staStyle 版少认领范围/传染/候选竞争展示），
  预览由 `cascadeDescribe.ts` 纯函数驱动。
- 测试：`tagStyleLeveledChain.test.ts` 25 例（标签级链最优先/跨级去重/
  截断/支线/默认分组/悬空组/memo 失效/沙箱 defer 沿级联下传与 none 截断/
  导出并集/预览）；`tagStyleSandbox.test.ts` 的链收集用例随并集语义修订。

### 7.3 行为不变性

全部新字段缺省时（无 forId 或各级均未设链），`getTagStyleForTag` 与
`getActiveTagStyle()`（纯全局链）逐字节等价；既有存档/协作 op/diff 零影响。
