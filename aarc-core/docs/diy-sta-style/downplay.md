# 自定义车站样式：downplay 机制与样式的交叉分析

> 本文原为主文档 `README.md` 第 8 节（2026-10-22 拆出），小节编号
> 8.1–8.4 不变。文中"第 3 节""4.1 约束 7"等坐标指主文档 §1–4；
> "5.5"指 [sandbox.md](sandbox.md)。

## 8. downplay 机制与样式的交叉分析

> 需求：线路或 span 被 downplay 时，相关车站应收到 downplay 处理后的颜色。
> 本节分析现状机制、找出交叉点，并给出新设计中的处理方式（对应 4.1 约束 7）。

### 8.1 downplay 机制现状

实现集中在 `src/models/stores/saveDerived/state/lineStateStore.ts`，有两个独立来源：

| 来源 | 粒度 | 生效条件 | 判定 |
|------|------|----------|------|
| **强调（accentuation）** | 整线（含支线跟随主线） | `accentuationEnabled` 且（导出中或预览开） | 不在强调列表内的线路 |
| **时间（time）** | 整线 + span 级（TimeSlice） | `effectiveTimeMoment` 为数值且（导出中或预览开） | `time.open > 当前时刻` |

淡化算法是确定性纯函数 `colorProcDownplay.convert`（`src/utils/colorUtils/colorProc/colorProcDownplay.ts`）：
HSL 去饱和（S→0）+ 亮度映射（`l * 0.4 + 60`，即 0–100 → 60–90）。
关键性质：**同一基础色永远映射到同一淡化色，与来源无关**。

宿主侧已消费的渲染对象：线路本体（lineCvsWorker，含渐变分支）、线路标签
（textTagCvsWorker）、延长按钮（lineExtendCvsWorker）、强调圈（emphasizeCvsWorker）、
简化线（lineSimplifiedCvsWorker）、地形平滑。渐变另有方向感知取色
（`getJunctionPtColor`，docs/rendering/branch-line-gradient.md §8.6）。

### 8.2 现状中"车站"各部件的 downplay 消费（不一致）

| 渲染对象 | 现状 | 位置 |
|----------|------|------|
| 单站圆圈（sta 且所属线路为同一家族） | ✅ 感知：`getStaColorFromSpan`——所有相邻 span 淡化→淡化色；任一未淡化→取未淡化 span 色；active 态不取 span 色 | `pointCvsWorker.ts:33` |
| 单站圆圈（非线路族多线共点） | ❌ 固定写死灰 `#999`，不反映任何线路色，也不随淡化变 | `pointCvsWorker.ts:202-204` |
| cluster 团（换乘站轮廓） | ❌ 完全无关：body 层固定 `config.ptStaExchangeLineColor`，carpet 固定背景色、core 固定填充色 | `clusterCvsWorker.ts:203-219` |
| 站名（staNameCvsWorker） | ❌ 不消费 downplay | — |
| 点链接（pointLinkCvsWorker） | ❌ 不消费 downplay | — |

结论：**当前只有"单站圆圈"这一种车站形态感知淡化**，且仅限线路族情形。用户需求
（线路/span 淡化 → 相关车站收到淡化后颜色）对新设计而言既是"保留现有能力"
（单站圆圈），也是**有意的行为增强**（团级 downplay 感知，见 8.3-2）。

### 8.3 与新计划的交叉点

**1. 输入面：颜色按"每条线路 × 该点位置"逐条决议，样式不理解 downplay**

downplay 规则（相邻 span 聚合、交界策略）是领域逻辑，不属于样式。样式收到的是
**逐线路决议后的颜色**（2026-10-16 修订：由单字段 resolvedColor 改为 per-line
双形态，见第 3 节 `StaPointInfo.relatedLines[].color`）：

- 对点的每条 relatedLine，宿主按 `getStaColorFromSpan(line, ptId)` 同规则决议：
  该点相邻 span 全淡化 → 淡化色；任一未淡化 → 原版色。例：点同时属于线路 A（全
  淡化）与线路 B（该点一侧淡化一侧不淡化）→ A 提供淡化色、B 提供原版色，
  用哪些、怎么用由样式决定。
- 决议结果**不以烘焙值下发**：`color.base` 是签名时刻的基础色快照（供脚本计算/
  混色），`color.ref` 是渲染引用（回放器每帧解析，随淡化更新）。
- default 样式用同样信息复刻现状：线路族取主线 ref（族判定与主线查找用
  `relatedLines[].parent`，语义同 `isLineFamily` + `find(l => !l.parent)`）、
  非线路族/无线点用 `palette.mark`（'#999'）、active 用 `palette.markActive`
  （'#000'）——"default 能复刻"即 API 完备性的验证标准。
- 现状用到的环境色（背景白、内部 fill 色、灰、链接标记 `#ccc` 等，含原写死的
  魔数）全部经 `palette` 传入（第 3 节 `StaRenderContext.palette`）。

**2. 团级 downplay 语义：规则由样式经 ColorRef 参数声明（2026-10-18 拍板）**

团是多站点多线路的聚合，淡化决议需要一条聚合规则。注意样式**不能在录制时自行
判定**——淡化是帧级状态，录制只发生在签名时刻，录制时读取会把结果冻结进录制
（与 FOB 同构，约束 6/7）。因此把规则做成 `ColorRef.clusterRule` 参数：样式录制时
静态声明，回放器每帧按声明对成员点跑 `getStaColorFromSpan` 判定并聚合：

| `clusterRule` | 语义 | 观感 |
|---|---|---|
| `'all'`（缺省） | 全成员点的相邻 span 全淡化，团才淡化 | 保守：任一成员存活则团保持原色 |
| `'any'` | 任一成员点全淡化，团即淡化 | 敏感 |
| `'none'` | 团永不淡化 | 现状行为 |

- 同一参数同时适用于团级 line ref（对团内属于该线的成员点聚合）与 palette ref
  （对全体成员点聚合），见第 3 节"颜色引用解析规则"。
- 团的颜色对象现状是配置色（body=`ptStaExchangeLineColor`、carpet=背景色、
  core=填充色），淡化即对这些配置色应用 `convert`（纯函数，宿主可每帧廉价解析）。
- default 样式用 `'all'`（点级"任一未淡化则不淡化"语义的推广；混合状态取原色）。
  这是对现状的行为增强（8.2 表第 3 行）。
  **2026-10-18 已实施（Batch B）**：default 的团级 palette ref（body/core/透明模式
  carpet 的 exchange、core 的 staFill、linkMark）全部声明 `clusterRule:'all'`，
  淡化线路上全成员淡化的换乘团随之变色；carpet 的 bg 挖空层保持字符串色值
  （擦除语义不淡化）。**行为变更需告知用户**：全淡化的换乘团/链接团颜色由配置
  原色变为淡化灰。淡化状态仍走引用逐帧解析，不进签名、不触发重录。
- **扩展（2026-10-20 已实施）**：line ref 的 `atPt: ptId` 参数，按指定成员点
  位置决议（即团级录制中借用某个成员点的点级决议结果），供"团内空间差异化
  淡化"（团的一侧淡化一侧不淡化）类样式使用——同一参数化思路的自然延伸。
  atPt 命中时 `clusterRule` 不参与；atPt 非团成员/不在该线上时回退常规聚合。
  点级录制中 atPt 按指定点位置决议；校验器要求 atPt 为有限数值、palette ref
  拒绝 atPt（无语义）。
- **方向扩展（2026-10-22 已实施）**：line ref 的 `side: 'prev'|'next'` 参数，
  按该点指定侧的相邻 span 单独决议（与 `relatedLines[].tangent` 同向）——
  解决"交界处两个方向淡化状态不同"的渲染需求：交界点的常规（无 side）决议
  是"任一未淡化→原版色"，样式无从得知哪一侧淡化；side 把决议粒度细化到
  单侧重，样式配合 `tangent.prev/next` 把两侧颜色各画在对应方向。团级聚合
  时逐成员点取该侧 span 判定后按 `clusterRule` 聚合；可与 atPt 叠加；
  端点缺该侧 span 时回退常规决议；校验器要求 side 为枚举值、palette ref
  拒绝 side（无语义）。

**3. 缓存签名交叉（关键设计约束）：淡化色走引用，不走烘焙**

录制缓存按几何签名（点/团的 id/pos/dir/size），而淡化状态由
`renderOptionsStore` 派生（`effectiveTimeMoment`、`accentuationEnabled`、
`exporting`、两个预览开关），**不在签名内**，且变化频率很高：动画导出逐帧
`setTimeMomentOverride` + 全量渲染（ExportImage.vue:223）、预览开关切换。
若把淡化色烘焙进录制结果，每次时间变化都使沙箱缓存失效 → 每帧一次沙箱往返，
动画导出场景不可接受。

因此（4.1 约束 7）：

- StaCanvas 的颜色属性支持**语义引用**：`ctx.strokeStyle = { $colorRef: 'line', lineId }`
  或 `{ $colorRef: 'palette', key: 'exchange' }`（引用枚举见第 3 节 `ColorRef`），
  回放器每帧解析。
- 录制缓存引用；**回放器每帧用 lineStateStore 解析为当时实际颜色**，解析上下文为
  当前回放的录制单元（点/团），逐单元决议规则见第 3 节"颜色引用解析规则"
  （成本 ≈ 现有 `getCachedStaColorFromSpan` 的每帧 Map 缓存，零额外开销）。
- 帧级上下文 `StaRenderFrameContext` 增加 `downplay: { enabled: boolean }` 之类
  的提示意义不大（解析器自己查 store），可不加；但"渲染选项变化触发重绘"沿用
  现有 `envStore.rerender` 机制，无需新通道。
- default 样式走执行适配器，同步直查 lineStateStore，天然每帧最新；自定义样式
  走录制+引用，行为对齐。两路径一致性由"解析器唯一"保证。
- 样式显式写死颜色值是允许的，但文档必须说明：烘焙色不随淡化状态更新。

**4. 决策对签名机制零影响**

淡化状态不进入几何签名，签名实现（`signatureChanged`、`clusterPolyCache`）
完全不动；颜色引用解析器是回放阶段的新增组件，挂在 worker 与
`lineStateStore` 之间。

### 8.4 待拍板（补充进第 7 节决策清单）

1. ~~团级 downplay 聚合规则是否按 8.3-2 的"全成员点全 span 淡化才淡化"？
   （替代方案：任一成员点未淡化即不淡化——语义等价，实现略简。）~~
   （2026-10-18 已拍板：参数化为 `ColorRef.clusterRule` 由样式声明，default 用
   `'all'`，见 8.3-2 与第 7 节第 6 条。**2026-10-18 已实施（Batch B）**。）
2. 非线路族共点站的 `#999` 是否也要随淡化映射为 `convert('#999')`？
   建议第一版维持 `#999` 不变（守住"不改变行为"底线），列为后续增强。
3. 站名（staNameCvsWorker）与点链接（pointLinkCvsWorker）的淡化感知不在本次
   拆分范围，是否单独立项？（现状两者均不感知，不影响本次行为一致。）
