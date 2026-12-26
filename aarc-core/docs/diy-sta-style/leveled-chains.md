# 车站样式多粒度级联（线路组 / 线路 / 控制点）：设计方案

> 状态：**批次 A（数据模型 + 决议核心）已落地**（2026-11-09：save/config 字段、
> chain.ts 重构、cascade.ts、18 例决议单测，行为不变，见 §10）；**批次 A2
> （参数分层）已落地**（2026-11-10：Line/LineGroup.staStyleParams、owner.ts、
> collect 预合并、团指纹、22 例单测，见 §9.4/§10）；**批次 B（渲染接线 +
> 级联运行时）已落地**（2026-11-10：cascadeRuntime.ts 共享 memo 层、§5 全部
> 接线点、帧级全局签名短路、14 例运行时单测 + 大存档实测，见 §6/§10）；
> **批次 C（UI）已落地**（2026-11-10：StaStyleChainEditor/StaStyleCascadePreview
> 共享组件、点/线/组三处接入、describeStaStyleCascade 级联预览、全局面板
> spread 开关、8 例预览单测，见 §7/§10）；**批次 D（收尾）已落地**
> （2026-11-10：README 指针、changelog、Diff.Test 补例，见 §10）——**功能
> 完整落地**，仅余 §9 开放问题留待后续。设计拍板：D1–D6 全部已定
> （§4.3/§4.4/§4.5）。**去重规则修订（2026-11-11）**：跨级去重改为按
> key + scope 配置签名（§4.1），同 key 不同 scope 的条目级联中并存。
> **参数跟随认领修订（2026-11-13）**：各级参数只作用于该级链认领的单元
> 类别（§9.4 补充拍板）。**该修订已作废（2026-12-07）**：静态近似在跨类别
> 接管（传染）场景结构性误伤，改 tagStyle 口径"参数恒参与合并"——认领
> 只影响绘制归属，不再影响参数可达性（§9.4 拍板 3 作废说明）。
> 前置阅读：[README.md](README.md) §4.2 样式注册与选择、§4.4 样式链（全局链 +
> `staStyleChainScopes` 单元类别作用域）；[../diy-style-params/README.md](../diy-style-params/README.md)
> （三层决议与 UI fallback 展示先例——本设计的级联展示与其同构）。
> 目标读者：后续实现该功能的开发者。

## 1. 需求与目标

目前车站样式链只有**存档级全局**一条（`config.staStyleChain` + 每条目四个类别
checkbox）。需求：对 **LineGroup / Line / ControlPoint** 三个粒度分别可配置
**优先级更高**的样式链（每条目同样有四个 checkbox 控制认领范围），渲染单元
未被本级接管时顺延给上级，上级也未接管则最终交由全局链、内置 default 兜底：

```
ControlPoint 链 → 所属 Line 链 → 所属 LineGroup 链 → 全局链(config) → 内置 default
```

UI 必须清楚体现"**此处如果不接管，会交由什么样式处理**"——即每一层都能看到
自己的上层级联（各级分别有哪些样式、是否设置）。

约束（继承既有体系）：

1. **不改变默认行为**：三级字段全部缺省时，渲染与现状逐像素一致。
2. 沙箱录制/回放模型不变：链选择是宿主侧行为，样式脚本不感知级联。
3. 渲染每帧高频：逐单元决议必须廉价（memo），wiring 重接只能发生在同步调用前。
4. 存档/协作/diff 零迁移：新字段全可选。

## 2. 现状关键事实（设计出发点）

- **链解析是"拼装 + 可变接线"**：`resolveStaStyleChain`（`staStyle/chain.ts:101`）
  把注册表 id 列表解析为 `StationStyle[]`，作用域含取消勾选的包 `ScopedStaStyle`
  （`scope.ts`），然后**就地重写**每个沙箱子样式的 `deferTarget` 与每个壳的
  `next`（共享实例上的可变状态）。worker 每帧经 `getActiveStaStyle()` 取用并
  即时重接——**接线本来就是易失的、随用随接的**，这是级联可行性的关键。
- **绘制/元信息调用全部同步**：`drawPoint`（pointCvsWorker 逐点）、`drawCluster`
  （clusterCvsWorker 逐团）、`drawLink`（pointLinkCvsWorker 逐条）、`meta`
  （staNameCvsWorker 经 `getStaPtStyleMeta` 逐点）都是同步调用——因此 wiring 可以
  按"逐单元调用前即时重接"细化粒度，无需把 defer 传递重构为参数式。
- **defer/scope 语义已是逐单元的**：空录制/`deferToDefault()`/scope 取消勾选 →
  顺延；显式 `none`/`drawNothing()` → 认领画空并**截断链**。级联只是把"链尾
  default"换成"下一级链"，语义天然衔接。
- **点 → 线路的归属判定有先例**：`collect.ts` 的 `computeNameNormal` 取"族内主线"
  （relatedLines 中首个无 `parent` 者，缺省首条）作代表线路；`relatedLines` 顺序
  来自 `saveStore.getLinesByPt`（存档 lines 顺序，稳定）。
- **团/链接有外层录制指纹**（clusterCvsWorker `ensureClusterRecordings`、
  pointLinkCvsWorker）：指纹含 style.id/recVersion/链参数/scopes JSON，指纹不变
  根本不会调用样式——级联后指纹必须覆盖"逐单元的决议结果"。点级无外层缓存，
  仅靠沙箱内部 stamp 失效。
- **params 机制与链正交**：全局值在 `config.staStyleParams[key]`、单元级覆盖在
  `ControlPoint.staStyleParams`，决议在样式实例内部按注册表 key 取——级联改变
  "谁认领"，不改变"参数从哪来"，本设计不动 params 机制（见 §9 开放问题 4）。
- **UI 先例**：`StyleScriptResourceConfig.vue` 的链条目（上移/下移/移除/添加 +
  四 scope checkbox + 参数按钮）；`StyleParamsForm` 的 values/fallbacks 双层展示
  （"本层值 / 下一层决议值"）正是"不接管时交给谁"的展示先例。
- **帧级全局语义不可逐单元化**：`clusterZOrder`（团+链接块垫到线路之下）是
  renderMainCvs 的一次性块级决策，级联后仍只取**全局链**第一个声明者（现状不变，
  各级链的 clusterZOrder 声明不生效——文档注明）。

## 3. 数据模型

`save.ts` 新增可选字段（三处同构，**批次 A 已实施**）：

```ts
interface ControlPoint {
    // …既有字段
    /** 点级车站样式链（注册表 id 列表，2026-11-09 设计）：优先级高于线路/线路组/
        全局；语义同 config.staStyleChain——靠前优先接管，未认领顺延上级 */
    staStyleChain?: string[]
    /** 点级链各样式的单元类别作用域：语义同 config.staStyleChainScopes */
    staStyleChainScopes?: Record<string, StaStyleScope>
    /** 点级链各样式的传染性（§4.4 spread）：键同 scopes（注册表 key），
        缺省 'off' 不落库 */
    staStyleChainSpread?: Record<string, StaStyleSpread>
}
interface Line {
    // …同三字段（链 + scopes + spread），级别低于 ControlPoint、高于 LineGroup
    /** 线路级链的竞争优先级（2026-11-09 拍板）：点/团/链接属于多条线路时，
        线路级归属取"设置了链"的候选线路中本值最大者；并列/全缺省退回
        §4.2 的确定性兜底（族内主线优先、存档顺序），即不写时行为不变。
        语义类比 Line.zIndex（多条线重叠时渲染次序的逐线数值竞争） */
    staStylePriority?: number
    /** 线路级车站样式参数（2026-11-10 批次 A2）：键控同点级，层级在
        点之下、组之上；归属按 staStylePriority 竞争（语义与拍板见 §9.4） */
    staStyleParams?: Record<string, number | boolean | string>
}
interface LineGroup {
    // …同四字段（链 + scopes + spread + staStylePriority），级别低于 Line、
    // 高于全局；组级候选 = 点所属各线路的 group 去重后设置了链的组，同法竞争
    /** 组级车站样式参数（2026-11-10 批次 A2）：语义同 Line.staStyleParams，
        层级低于线路级 */
    staStyleParams?: Record<string, number | boolean | string>
}
```

```ts
/** 传染性三态（2026-11-09，§4.4）：off=仅团自身；cluster=团+全成员点；
    link=沿非 dot 点连接洪泛至整个"团-链接连通分量" */
type StaStyleSpread = 'off' | 'cluster' | 'link'
```

**级别永远是主键，`staStylePriority` 只做同级 tiebreaker**：优先级不让低级别
越级（点 > 线 > 组 > 全局的级联顺序不变），只决定"同一级别多个候选所有者
（多条线路/多个组）谁出场"。这比全局混排可控得多，且缺省时零行为变化。

- `StaStyleScope` 复用 `config.ts` 现有类型（四类别：singleLine /
  singlePtTransfer / cluster / clusterMember，缺省 = 勾选）；spread 用**并行
  map**（不动 StaStyleScope 形状），全局侧对应新增 `config.staStyleChainSpread`
  （必填 + configDefault `{}` 兜底）。
- 链元素为注册表 key（`res:{条目id}`），与全局链同源；指向未注册样式的 id 沿用
  现有"截断解析"降级语义（跨存档分享/协作对端缺资源时优雅退化，只截断本级、
  级联继续）。显式 `'default'` 自 2026-12-08 起为**级联截断符**（见 §4.1），
  两者语义分流。
- 全可选 → `saveNormalize` 无需补齐；`AARC.Diff` 走通用对象 diff（同
  `staStyleParams` 先例，落地时 Diff.Test 补例）；协作 op 走既有 save 变更通道。
- 支线（`parent` 非空）不单独被查询：点级级联的代表线路恒为**族内主线**
  （见 §4.2）；直接编辑支线的链只在该支线被显式选作代表时才有意义——v1 规定
  代表线路 = 族内主线，支线链字段不生效（UI 隐藏或置灰并提示，见 §7）。

## 4. 核心设计：级联决议 = 链的按级拼接

### 4.1 关键洞察

多级级联不需要新机制——把各级解析出的 `StationStyle` 列表**按优先级拼接成一条
链**，统一走现有 wiring/defer/scope/none 机制：

```
resolveStaStyleCascade(unitCtx):
    styles = concat(
        resolveLevel(pt?.staStyleChain,   pt?.staStyleChainScopes),
        resolveLevel(line?.staStyleChain, line?.staStyleChainScopes),
        resolveLevel(group?.staStyleChain, group?.staStyleChainScopes),
        resolveLevel(config.staStyleChain, config.staStyleChainScopes),
    )  // 逐级做：注册表查找、未注册 id 本级截断、显式 'default' 级联截断（见下）、
       // **跨级**去重、ScopedStaStyle 包装
    wire(styles)  // 与现状同一遍循环：deferTarget/next 指向列表下一个，链尾 default
```

- **显式 `'default'` = 级联截断符**（2026-12-08）：任一级链含 `'default'` 即
  "级联到此为止"——本级其后条目忽略，**更低级不再拼接**，由内置 default 兜底。
  用途：全局/上级设了自定义样式时，某个点/线/组可经链编辑器添加"默认样式
  （不再沿用下级）"回落内置默认（此前 UI 不提供该选项，语义上也盖不过下级）。
  与未注册 id 的"只截断本级"容错降级语义分流（`resolveStaStyleList` 返回
  `{ entries, cut }`，级联循环见 cut 即停）；传染前置（§4.4）不受截断影响。
  级联预览对应标注：截断层 `cutsBelow`、其后各级 `cutOff`、default 之后条目
  `ignored`；`staStyleLeveledParamDecls` 的参数并集同样不再纳入更低层。

- **跨级去重按 key + scope 配置**（2026-11-11 修订）：去重键 =
  `key + scope 配置签名`（`scope.ts` 的 `staScopeDedupSig`，仅记录被取消勾选
  的类别，全勾选/未设置为 `''`）。同一 key 以**相同 scope 配置**出现在多级时
  只保留最高级那次（现有"重复 id 跳过"语义的自然延伸）；以**不同 scope
  配置**出现时视为不同条目，在级联中并存——典型场景：全局挂了样式 X 且认领
  全部类别，组级也挂 X 但取消勾选"单线站"，则组级 X 只接管组的非单线站，
  单线站顺延到全局的 X（而非内置兜底）。接线安全性：所有
  deferTarget/next 恒指向拼接列表中**更靠后**的条目或链尾 default，位置前递
  不构成环；同 key 不同 scope 时至多一个裸实例条目（其余包 ScopedStaStyle
  壳），瞬时自接总会被后续条目的接线覆盖。spread 配置**不进**去重键——同
  key 同 scope 时保留最高级条目及其 spread 语义。
- **`none` 截断整条级联**：显式画空 = 认领，上级下级都不再问（既有语义，不变）。
- `resolveStaStyleChain` 重构为纯函数 `resolveStaStyleList(chain, scopesMap)`
  （scopes 改为参数传入，不再内部读 configStore），级联与全局两路共用；
  `getActiveStaStyle()` 保持签名不变（= 全局级的级联），行为不变。
  **（批次 A 已实施：`resolveStaStyleList(StaStyleLevelConfig, seen)` +
  `wireStaStyleEntries`，产物条目 `ResolvedStaStyleEntry` 携 level/priority/
  position/spread/scopeAllowsCluster/memberOrder 元数据。）**

### 4.2 渲染单元的归属判定（unitCtx）

| 单元 | 级联上下文 | 类别 |
|---|---|---|
| 普通点 / 单线站 / 单点换乘站 | 点自身 → 代表线路 → 组 → 全局 | scope.ts 现判定 |
| 团内成员点的点级绘制 | 点自身 → 代表线路 → 组 → 全局（弱/强传染可前置，§4.4） | `clusterMember` |
| 车站团（真实团/伪集群/链接团） | 全体成员点的级联按 §4.3 竞争合并 | `cluster` |
| pointLink | 两端点按 §4.3 同法竞争合并（§4.5，D6 已拍板；强传染可前置，§4.4） | `cluster` |

线路级归属判定（点 → Line，2026-11-09 修订为优先级竞争，**批次 A 已实施**
`getStaStyleOwnerLine`）：候选 = 点所属各**线路族的主线**（`relatedLines` 按族
`parent||id` 去重，每族取无 `parent` 者，缺省首条）中**设置了链**的线路；取
`staStylePriority` 最大者出场，并列或全缺省时按"族内主线优先、存档 lines
顺序"兜底（与 `computeNameNormal`/default 取色同口径——无优先级字段时行为与
旧规则完全一致）。点不属于任何线路、或所有候选线路均未设链 → 跳过线路级。
组级同构（`getStaStyleOwnerGroup`）：候选 = 点所属各线路的 `group` 去重后设置了
链的组，同法取优先级；`Line.group` 悬空（组不存在）的线路不贡献组候选。

拍板理由：一个换乘点属于多个线路族时必须有确定性唯一答案。优先级字段把
"谁出场"交给用户显式控制（需求场景：两条线都设了链且都接管点绘制）；缺省
兜底规则（第一族主线）稳定（存档 lines 顺序）且与既有视觉语义（站名法向、
圆圈描边取色）一致。换乘点想按线路之外的方式差异化应使用点级链（这正是点级
存在的意义）；想整体换边用优先级，想单点特化用点级链。

### 4.3 团的归属竞争：成员多样式时优先级高者获得整个团（2026-11-09 已拍板，批次 A 已实施）

问题：团成员的级联可能把"认领 cluster 类别"的权利导向不同样式（A 点的级联
首肯样式 X、B 点的首肯 Y），而团的 `drawCluster` 只有一次——谁画？

竞争规则（确定性，实现为 `mergeUnitEntries`）：

1. 每个成员点沿自身级联找出所有 scope 允许 `'cluster'` 的条目，每条目携
   **优先级元组**：`(级级别: 点4>线3>组2>全局1, staStylePriority ?? 0,
   链内位置倒序, 成员顺序)`——级别仍为主键（§3 拍板），显式优先级只在同级
   分胜负；
2. 全成员的候选条目按元组降序**合并、去重**，得到团的**合并链**；
3. **D1 已拍板：合并链**（非严格独占）——团交由合并链渲染，链首即"获得
   整个团"的样式；其余候选仍按既有 defer 语义承接空槽（保留槽位级委托红利，
   与全局链语义一致）。

### 4.4 传染性（spread）：获胜样式的管辖域（2026-11-09 已拍板，批次 A 已实施）

开关三态（字段名 `spread`，**D2 已拍板：链条目级用户配置**，与四类别
checkbox 并列，存储见 §3 并行 map；传染是"该样式在此存档的组合方式"而非
样式本质，且条目级配置零沙箱协议改动。备选"脚本声明默认值 + 条目覆盖"
留 v2）：

- `off`（缺省）：获胜者只画团本身；成员点的点级绘制/meta 各按自身级联。
- `cluster`（弱）：获胜者 W 统一接管全团成员点的点级绘制与 meta。
- `link`（强）：上述接管沿**非 dot 点连接**（fat/thin/cluster——会生成
  伪集群/链接团的类型；**D4 已拍板**：dot/dotCover 是视觉连接非换乘统一体，
  与伪集群排除 dot 的既有口径一致，不跨越；dot 链接自身绘制仍归端点级联）
  洪泛到整个"团-链接连通分量"：分量内所有团、所有成员点、链接的绘制/meta
  都以 W 为首。

实现 = **级联前置（静态，`computeStaStyleSpread`）**：感染发生时把 W **连同其
scope 包装**（**D5 已拍板：不绕过**——scope 是"该条目管哪些类别"的全局一致
语义，spread 是"管辖域"的正交轴，两轴都生效；scope 关闭的类别照常 defer
顺延。推论：`spread=弱 + clusterMember 未勾选 ≈ off`、`spread=强 +
clusterMember 未勾选 = 只统一分量内各团/链接的团级绘制`，UI 预览需对这两种
组合给出提示）前置插入被感染单元的级联；样式自身的 defer/none 语义保留
（W defer 时顺位给被感染单元原级联）。认领的动态性（录制期才知 defer/none）
与传染的静态性（只改级联组成）不纠缠，规避"获胜取决于传染、传染取决于获胜"
的循环；沙箱协议零改动（纯宿主侧）。连通分量用并查集求（点 = 节点，
团内 clique + 非 dot 链接为边）。

碰撞规则（**D3 已拍板**）：两个获胜者的洪泛相交时，按 §4.3 优先级元组逐
单元分胜负；再并列取团级 collect 稳定序先者（实现：memberOrder = 来源团顺序）。

指纹与失效：团/链接外层指纹由"代表点级联 id"升级为"逐团合并链 id + 被前置
的感染者 id"；感染状态 memo 化（输入 = 相关链字段/scopes/spread/签名版本），
变化时重算洪泛（O(连通分量)）。点级无外层缓存，级联前置即刻生效。

UI：点级级联预览须显示感染态（"本点由「样式W」经团传染接管"）；团级预览
列出竞争候选与优先级元组、获胜者、spread 域。可视化是本机制可用性的前提。

### 4.5 pointLink 的归属（D6 已拍板：双端点合并，批次 A 已实施）

初版方案（§4.2 表曾取"首端点级联"）存在**死配置**问题：仅第二端点侧
（点/线/组）设了链时，该配置对这条链接永远不生效（链接只看首端点），
优先级也无法补救。链接本质是"二成员渲染单元"，与团同构——**D6 已拍板：
链接归属 = 两端点按 §4.3 同一规则竞争合并**（成员 = 两端点，`endIds`
顺序作优先级元组末位 tiebreak），首端点规则退化为最终并列兜底。各配置
下的绘制者：

| 配置 | 链接绘制者 |
|---|---|
| 无任何级别配置 | 全局链第一个 scope 允许 cluster 且实际认领的样式；全 defer/空链 → default |
| 仅一端侧有链 | 该端候选优先；defer → 全局 → default（合并方案下无死配置） |
| 两端都有链 | 优先级元组（级别→staStylePriority→链内位置→端点顺序）分胜负；链首先问，defer 顺延给另一端候选 |
| 候选 scope 未勾 cluster | 不是链接候选（画团不画链接），顺延 |
| 弱传染（spread=cluster） | 不影响链接（链接非"团内"单元）；但成员点被前置的 W 若允许 cluster，经端点级联自然成为链接候选 |
| 强传染（spread=link） | W 前置进链接合并链（带 scope 包装，D5），优先画分量内全部链接；两强碰撞按元组逐链接分胜负 |
| dot/dotCover 链接 | 洪泛不跨越（D4）；由两端点各自（可能被所属团前置的）级联合并决定，两分量不互渗 |
| cluster 型链接 | **两个单元**：虚线本体走本表（drawLink）；链接团轮廓+linkMark 走 §4.3 团规则（drawCluster），可能由不同样式绘制 |
| 拖动中（任一端 active） | 当帧 default 兜底，不进签名不积累录制（既有语义，不变） |

动态认领不变：样式未实现 drawLink / 三槽全空 / deferToDefault → 顺延；
none/drawNothing → 画空并截断。链接外层指纹追加两端点合并链 id + 感染者 id。

### 4.6 级联决议结果类型

```ts
interface StaStyleCascade {
    style: StationStyle            // 拼接后的链（或单样式/default），已 wiring
    /** 各级摘要（UI 级联预览与指纹共用）：level + 原始 chain + 是否有效设置 */
    levels: { level: 'point'|'line'|'group'|'global', chain: string[], ... }[]
}
```

## 5. 渲染接线改动点

| 位置 | 现状 | 改动 |
|---|---|---|
| `pointCvsWorker.renderPoint` | `PointFrameCtx.style` 帧级缓存一次 | 逐点 `getStaStyleForPoint(pt).style`（memo，见 §6；含 §4.4 感染前置）；`isolate` 判定同步改为逐点 |
| `clusterCvsWorker.ensureClusterRecordings` | 整帧一个 style，整批录制 | 逐团按 §4.3 合并链 + §4.4 感染前置录制；外层指纹追加**逐团合并链 id + 被前置的感染者 id** + 各级 scopes/spread JSON——链字段变化 → 指纹失配 → 整体重录（与现有 staStyleChainScopes 同策略） |
| `pointLinkCvsWorker` | 同构外层指纹 | 逐链接按双端点合并决议（§4.5；强传染可前置，§4.4）；指纹同法追加 |
| `staNameCvsWorker` | `getStaPtStyleMeta(pt)` 问全局链 | 改问该点级联（函数本体改，调用点不变） |
| `mainCvsDispatcher` 导出前排空 | `getActiveSandboxedStaStyles()` 取全局链 | 改取**全局链 ∪ 存档内全部点/线/组链**的沙箱样式并集（遍历 save 字段收集 id，注册表过滤） |
| 帧级 `clusterZOrder` | 全局链第一个声明者 | **不变**（帧级语义，见 §2 末条） |

沙箱样式实例的内部录制缓存（stamp  keyed by info + params）跨单元共享，无冲突；
链位置不进 stamp（defer 是宿主侧回放行为，由逐单元 JIT wiring 保证）。

## 6. 缓存与失效

- **决议 memo**：级联产物按"各级字段引用元组"缓存——
  `Map<ptId, { refs: [ptChain, ptScopes, lineChain, …, globalScopes], result }>`，
  字段是 save/config 对象上的数组/对象，引用不变（编辑面板同对象改值会换引用或
  经 rerender 清缓存）则跳过重拼装；wiring 每帧仍需重接（现状即如此，廉价）。
  线路/组级解析结果另按自身字段引用 memo（多点共享同一线路的解析）。
  团合并链与传染洪泛（§4.3/§4.4）按"相关链字段/scopes/spread + 团签名"memo，
  输入变化时重算。**（memo 随批次 B 接线落地，批次 A 未做。）**
- **失效触发**：UI 改任一级链/scopes/spread → `envStore.rerender([], [])`
  （既有约定）→ 点级当帧重决议；团/链接经外层指纹失配重录。注册表变化
  （样式加载/卸载）经既有 recVersion 通道。
- **性能预算**：大存档（数千点）每帧逐点决议 = 每点一次 Map 查找（命中）+ 一次
  wiring（数个属性写）；拼装仅在字段变化时发生。落地时以 ~5000 点存档实测
  帧耗时，超预算再引入"帧级签名字符串"短路。
- **批次 B 落地补记（2026-11-10）**：memo 层实现为 `cascadeRuntime.ts`——点级
  基础条目按"引用元组"逐点 memo（归属查询经 owner.ts 逐点签名 memo 加速）；
  传染洪泛结果两级失效（点级绘制 cheap 校验 / 团与链接 worker 每帧通道主动
  校验成员条目数组身份）；链对象按条目数组身份 WeakMap 缓存、接线每次取用前
  即时重接（共享实例易失，批量预接会被后接者覆盖）。实测（5000 点全聚团、
  线级+全局链的最坏形态，M 系 Mac/vitest node）：无短路热帧逐点 ~64ms、
  洪泛主动校验 ~38ms——超预算，遂启用预留的**帧级全局签名短路**：
  `mainCvsDispatcher.renderMainCvs` 帧入口 `prepareStaCascadeFrame()` 对全部
  级联输入做 O(n) raw 遍历双哈希（~2.9ms），与上帧一致则开门——门内热帧
  逐点 ~12ms（点级快速通道仍逐点比对本点与全局链字段的响应式引用，保持
  Vue 依赖跟踪）、门内洪泛校验 ~0ms；门在宏任务结尾自动关闭，帧外取用
  （编辑面板等）走完整校验路径。冷启动 ~6.8s 几乎全部来自 staClusterStore
  首次建团（批次 B 前即存在），级联自身冷拼装占比可忽略。

## 7. UI 设计

### 7.1 抽取轻量链编辑器

从 `StyleScriptResourceConfig.vue` 抽出 **`StaStyleChainEditor.vue`**（共享组件，
`sidebars/configs/shared/`）：条目列表（样式 displayName + 头像小图）、上移/下移/
移除/添加（候选 = 已加载注册表条目）、每条目四 scope checkbox + **spread 三态
开关**（关/团内/点连接，§4.4）、可选"参数"按钮（复用现有 params 弹窗）。
全局面板（`StaStylesConfig.vue` 的 spec）保持完整版资源管理 UI 不变（其链条目
同步获得 spread 开关）；三处新 UI 用轻量编辑器。

### 7.2 三处接入与级联预览

每处结构相同：**本级链编辑器 + 级联预览表**。预览由纯函数
`describeStaStyleCascade(target)` 驱动（返回各级
`{ label, owner, chain: {id, displayName}[], set: boolean }`），UI 只渲染——
纯函数同时是单测断言对象。

- **ControlPointOptions**"车站样式"区块（置于现有"车站样式参数"区块上方）：
  本点链编辑器；预览列：本点 → 所属线路「1号线」（其链摘要 / "未设置"灰字）
  → 线路组「XX组」→ 全局（各样式名）→ 内置默认样式（兜底，固定项）。
  换乘点的线路级预览列出**全部候选线路及其优先级**并高亮生效者：
  "线路级候选：1号线（优先级 10，生效）/ 2号线（优先级 5）"，无优先级时
  附注兜底规则："本点属于多条线路，级联取「X号线」（族内主线；可在各线路
  设置中用优先级调整）"。被传染时显示感染态（§4.4）。
- **LineOptions** 同构区块：本级 → 所属线路组 → 全局 → 内置默认；
  链编辑器旁加"优先级"数值输入（`staStylePriority`，附说明"同站多条线路
  都设了样式时，值大者接管"）。支线（`parent` 非空）额外提示："支线的车站
  样式跟随主线「X」，此处设置不生效"（v1 隐藏编辑器或置灰，见 §9 开放问题 3）。
- **LineGroupConfig** 同构区块：本级（含优先级输入）→ 全局 → 内置默认。
- 预览每层标注认领范围摘要（如"仅接管：换乘团"——该级全部条目 scope 的并集
  描述），未设置的层标"未设置，顺延"；spread 与 scope 的矛盾组合
  （§4.4 D5 推论）给警告提示。

### 7.3 文案

沿用全局面板既有语义词汇："接管""顺延""兜底"；级联预览标题统一为
"本层未接管的渲染将依次交由："。

## 8. 测试计划

- `staStyleLeveledChain.test.ts`（新增，**批次 A 已实施 18 例**）：
  - 优先级：点 > 线 > 组 > 全局 > default（defer 沿级下行、content/none 截断）；
  - 跨级去重（同 key 同 scope 配置多级出现只留最高级；同 key 不同 scope
    配置视为不同条目并存——高级取消勾选的类别顺延到低级同一样式，2026-11-11
    修订）；
  - scope 顺延：某级条目取消勾选类别 → 该类别落到下级；
  - 代表线路：优先级竞争 / 族内主线兜底 / 无线路点跳两级 / 悬空 group 跳级；
  - 团归属（§4.3）：优先级元组排序、跨成员去重、合并链 defer 顺序；
  - 传染（§4.4）：弱=成员前置、强=连通分量洪泛、碰撞规则、非 dot 跨越、
    scope 不绕过（关闭类别照常顺延）；
  - 链接归属（§4.5）：双端点合并、死配置消除、强传染前置、dot 不跨越；
  - 全字段缺省 = 纯全局链（与 `getActiveStaStyle()` 结果等价）。
- 现有 `staStyleChain.test.ts` / `staStyleScope.test.ts` / `sandboxStaStyle.test.ts`
  保持全绿（全局级行为不变回归，批次 A 已验证 184 例）。
- clusterCvsWorker 指纹：改任一级链/scopes/spread → 重录（仿现有 scopes 指纹用例）。
  **（批次 B 已实施，见下）**
- `staStyleCascadeRuntime.test.ts`（新增，**批次 B 已实施 14 例**）：
  点级 memo 失效（换引用/原位 push/注册表版本）；逐点级联逐级命中与全局等价；
  弱传染前置（获胜者压过成员更高级条目、取消传染回落、cheap 路径滞后语义）；
  洪泛 memo 命中与清空重算、成员链变化主动校验检出；链接双端点合并按级别
  分胜负；链对象按条目身份复用；点级 meta 级联；沙箱样式全集并集；
  clusterCvsWorker 指纹失效三重（改线级链/scope 取消 cluster/spread 配置变化
  → 整体重录）。
- `staStyleCascadeDescribe.test.ts`（新增，**批次 C 已实施 8 例**）：
  点目标逐级摘要与缺省；线路级候选（换乘点全候选/优先级生效/兜底附注/未设链
  过滤）；条目元数据（scope 摘要并集、spread 矛盾警告两种文案、未加载标注、
  默认样式）；感染态与渲染洪泛同源；线路目标（组级摘要、悬空组降级、支线
  附注）；组目标层级。
- `AARC.Diff.Test`：新字段 diff 用例（一条即可，仿 StyleParamsFields 例）。
  **（批次 D 已实施；参数分层字段用例已随批次 A2 先行落地）**
- `staStyleLeveledParams.test.ts`（新增，**批次 A2 已实施 22 例**）：
  参数归属（设参数过滤/优先级竞争/族内主线兜底/支线不生效/悬空组跳级）、
  预合并（三层缺省短路、原引用保持、点>线>组逐键覆盖、空对象视同未设）、
  collect 集成（点/团 styleParams = 预合并值）、决议集成（并入 unit 层口径、
  scope 过滤、团内唯一取成员合并值）。

## 9. 开放问题

1. ~~换乘点代表线路取"第一族主线"是否可接受~~ **已由 `staStylePriority`
   解决（2026-11-09）**：同级多候选由优先级数值分胜负，缺省退回第一族主线。
   残余备选：点级显式"跟随哪条线路"（`ControlPoint.staStyleLine?: number`，
   覆盖优先级判定）——v1 不做，先观察优先级是否够用。
2. ~~团的代表点规则（首个成员 vs 尺寸最大成员）~~ **已被 §4.3 合并链取代
   （2026-11-09）**：团归属不再取代表点，全成员竞争合并；成员顺序仅作优先级
   元组的末位 tiebreak。
3. **支线链**：v1 规定不生效（代表线路恒为主线）；若用户反馈需要，改为
   "支线点先问支线链再问主线链"（级联多插一级，机制不变）。
4. **params 是否也分级**（Line/LineGroup 级参数值）？~~本计划不做~~ **已拍板并
   实施（2026-11-10，批次 A2，见 §10）**。四个语义点的拍板结果：
   1. **键控方式**：沿袭点级"按参数名、作用于当前认领样式"（简单方案；
      按 styleId 键控留作后备，有真实需求再加）；
   2. **多点共线归属**：取 owner 线/owner 组（与链归属同一竞争规则，
      `getStaStyleParamsOwnerLine/Group`，`owner.ts`）。**补充拍板**：参数
      归属候选 = 设了 `staStyleParams` 的族内主线/组，**不要求设链**——链与
      参数是正交字段，"设参数不设链"不应成为死配置（链归属仍按"设链"过滤，
      两者都设时同一竞争规则自然同主）；支线参数与支线链同规则不生效；
   3. **scope 映射**：并入现有 unit 层（collect 时把"点 ?? owner 线 ??
      owner 组"预合并成一张 unitValues，`mergeLeveledStaStyleParams`），
      `resolveStyleParams`/`resolveClusterStyleParams` 签名与决议口径不变，
      决议变为 `(点 ?? 线 ?? 组) ?? 全局 ?? 默认`。表达不了的"线内统一
      强制"（线级可设、点级不可设）待有真实需求再以增量 scope 值追加，
      不推翻本方案。**补充拍板（2026-11-13，"参数跟随认领"）**：各级参数
      只作用于该级链**实际认领的单元类别**——预合并按渲染单元类别过滤
      （`levelClaimsCategory`），某级链上取消勾选某类别后，该级参数对这类
      单元一并跳过（顺延给下级参数/全局/默认）。动机：2026-11-11 去重修订
      后，同一样式可在低级链接管高级链取消勾选的类别，若高级参数仍压低级，
      出现"组级样式渲染却吃线路参数"的错位。判定口径为静态近似：未设链 =
      全认领（上述正交字段拍板不推翻）；设链时看 'default' 截断前是否有
      scope 允许该类别的条目，不考虑条目运行时 defer 与未注册 id 截断
      （参数表不随样式加载状态闪烁）。团级渲染的成员参数表按 'cluster'
      类别重过滤（`collectClusterInfo`），与点级表（按成员点自身类别）
      分开——外层录制指纹同口径。**补充拍板已作废（2026-12-07）**：静态
      近似按"单元自身类别"推断绘制者，而传染（spread=cluster/link）让
      绘制者来自另一类别——跨类别接管时实际在画的样式拿不到本层参数
      （功能性误伤，用户只能退到点级逐点设置）。改为 tagStyle 口径
      **"参数恒参与合并"**：点 ?? 线 ?? 组逐键覆盖全部进 unit 值表，
      链认领只影响**绘制归属**，不再影响**参数可达性**；同名参数只被
      声明它的样式消费，未消费即无害。`mergeLeveledStaStyleParams` 的
      `category` 形参与 `levelClaimsCategory` 一并删除，团级成员表不再
      重过滤。存量渲染可能变化（此前被过滤的层参数开始生效），属修复
      意图内的行为修正；
   4. **链接**：**不推翻**——pointLink 样式参数维持只看全局值，端点/线/组
      覆盖不聚合进链接（pointLinkCvsWorker 参数路径与指纹零改动）。
   失效链路：点级/团级经沙箱内部 stamp（键含生效参数）自动失效；团外层
   指纹的成员参数项改为预合并值（`clusterCvsWorker.ensureClusterRecordings`），
   线/组参数变化经指纹失配整体重录。~~UI（线/组级参数编辑入口、fallback
   展示）随批次 C 一并设计。~~ **已落地（2026-11-10 批次 C 追加，见 §10）**：
   LineOptions/LineGroupConfig 的"车站样式"区块内嵌共享组件
   `StaStyleUnitParamsEditor`（折叠式参数表单），声明并集与 fallback 由
   cascadeDescribe 纯函数（`staStyleLeveledParamDecls`/`staStyleParamFallbacksOf`）
   供给；点级参数表单 fallback 同步升级为分层决议（线 ?? 组 ?? 全局 ?? 默认）。
5. **级联预览是否显示"实际认领者"**（哪个样式最终认领该点）？认领状态是渲染期
   缓存（peekPointClaim），编辑面板拿不到可靠快照——与 params 的"取并集不做
   认领过滤"同款限制，v1 只显示级联结构不显示认领结果。
6. ~~团竞争与传染性的待拍板点~~ **D1–D5 已全部拍板（2026-11-09，见
   §4.3/§4.4）**：合并链 / 链条目级配置 / 优先级元组碰撞 / 非 dot 跨越 /
   scope 不绕过。
7. ~~pointLink 归属：首端点 vs 双端点合并~~ **D6 已拍板（2026-11-09）：双端点
   合并**（与 §4.3 同构、消除死配置，见 §4.5）。

## 10. 实施批次

- **批次 A（数据 + 决议核心）** ✅ 已实施（2026-11-09；既有全量单测 1492 例
  与 type-check 全绿）：save.ts 三处字段（链 + scopes + spread +
  staStylePriority）+ `config.staStyleChainSpread`；chain.ts 重构
  `resolveStaStyleList(levelCfg, seen)` 纯函数 + `wireStaStyleEntries` +
  `ResolvedStaStyleEntry` 元数据；新增 `cascade.ts`（代表线路/组优先级竞争、
  点级联拼接、团/链接合并 `mergeUnitEntries`、传染洪泛
  `computeStaStyleSpread`）；`staStyleLeveledChain.test.ts` 18 例。
  行为不变（全缺省 = 纯全局链）。偏差：memo（§6）移到批次 B 随接线落地。
- **批次 A2（参数分层）** ✅ 已实施（2026-11-10；既有全量单测与 type-check
  全绿）：`Line/LineGroup.staStyleParams` 字段；归属查询抽到 `owner.ts`
  （`getStaStyleParamsOwnerLine/Group`，与链归属同一竞争规则、候选按
  "设参数"过滤；`cascade.ts` 再导出保持既有路径），顺带消除
  collect → cascade → chain → collect 的潜在循环依赖；`collect.ts` 预合并
  `mergeLeveledStaStyleParams`（三层全缺省返回 undefined、仅点层返回原引用，
  零开销短路）；团外层指纹成员参数项改预合并值；`staStyleLeveledParams.test.ts`
  22 例；`AARC.Diff.Test` 补 keyed 数组元素参数字段用例。拍板见 §9.4。
  行为不变（三层全缺省 = 分层前逐字节一致）。链接参数维持只看全局值
  （拍板 4），pointLink 侧零改动；线/组参数编辑 UI 随批次 C 设计。
- **批次 B（渲染接线）** ✅ 已实施（2026-11-10；全量单测 1528 例与双端
  type-check 全绿）：§5 表全部接线点——`pointCvsWorker` 逐点
  `getStaStyleForPoint`（isolate 判定同步逐点）；`clusterCvsWorker` 逐团
  合并链录制（伪集群/链接团逻辑收编进 runtime 单元集，多边形构建同源同序）、
  外层指纹升级为逐团"链 id:recVersion + 链参数 + 成员预合并参数 + 条目
  元数据（key/spread/scopeAllowsCluster）"；`pointLinkCvsWorker` 逐链接
  双端点合并链录制与同款指纹（链接参数维持全局值，§9.4 拍板 4 不推翻）；
  `staNameCvsWorker`/`ControlPointOptions` 的 meta 查询改问该点级联（函数
  本体迁至 cascadeRuntime）；`mainCvsDispatcher` 导出前排空改取全局 ∪
  点/线/组链的沙箱样式并集（`clusterZOrder` 维持帧级全局链首，§5 末行）。
  memo 层落地为**新增模块 `cascadeRuntime.ts`**（§6 落地补记）：点级引用
  元组 memo、洪泛两级失效（cheap/主动校验）、链对象身份缓存 + 每次取用
  即时重接；`registry` 增版本计数；`chain.ts` 接线/构建拆分
  （`rewireStaStyleEntries`/`staStyleChainObjectOf`）；`owner.ts` 增归属
  签名 memo；undo/协作通道经 `resetterStore` 挂 `clearStaCascadeMemo()`。
  `staStyleCascadeRuntime.test.ts` 14 例。大存档实测超预算后启用 §6 预留的
  帧级全局签名短路（`prepareStaCascadeFrame`，数字见 §6）。偏差：§5 原拟
  "逐团合并链 id + 被前置的感染者 id + scopes/spread JSON"指纹实现为
  逐团链 id:recVersion + 条目元数据（spread/scope 入元数据，等效且更省）；
  memo 结构以 cascadeRuntime 为准（§6 的 Map 结构描述为设计稿口径）。
- **批次 C（UI）** ✅ 已实施（2026-11-10；全量单测 1536 例与双端 type-check
  全绿）：`sidebars/configs/shared/` 新增 **`StaStyleChainEditor.vue`**（轻量链
  编辑器：上移/移除/添加 + 四 scope 勾选 + spread 三态，所有写入按 §6 memo
  约定"换引用"并剪空回落 undefined，随后整帧重绘；内置 default 条目不渲染
  scope/spread 开关）与 **`StaStyleCascadePreview.vue`**（§7.2 级联预览的纯渲染
  组件）；新增 `cascadeDescribe.ts` 的 **`describeStaStyleCascade`**（点/线/组
  三种目标 → 各级链摘要、归属者、认领范围并集、线路级候选与优先级、spread/scope
  矛盾警告、附注；点目标附感染态——直接复用 cascadeRuntime 洪泛结果，与渲染
  同源）。三处接入：ControlPointOptions 新增"车站样式"区块（置于"车站样式
  参数"上方，sta 点且线路类型有车站时显示）；LineOptions 主线新增"车站样式"
  行（编辑器 + staStylePriority 输入 + 预览），支线只显示"跟随主线"提示（v1
  不生效，§9.3）；LineGroupConfig 每组可展开"车站样式"区块（编辑器 + 优先级 +
  预览）。全局面板（StyleScriptResourceConfig/StaStylesConfig spec）链条目同步
  获得 spread 三态（`spec.chainSpread` 可选注入，标签样式不涉及）；scope/spread
  的勾选框与三态定义抽到 `scope.ts`（`staScopeCheckboxDefs`/`staSpreadOptions`）
  供全局与各级编辑器共用。`owner.ts` 导出 `getStaStyleFamilyMainLines`（候选
  列表）。**顺带修复**：全局面板 scopes 写入原为外层对象原位改值，批次 B 的
  memo 以引用判失效会读不到变化——改为换外层引用写入（与 §6 约定一致）。
  `staStyleCascadeDescribe.test.ts` 8 例。偏差：§7.1 的"可选参数按钮"未做
  （params 与链正交，线/组级参数编辑入口仍随 §9.4 待办另行设计）；§7.2 支线
  "隐藏编辑器或置灰"实现为只显示提示。
- **批次 D（收尾）** ✅ 已实施（2026-11-10；前端全量单测 1536 例、
  AARC.Diff.Test 185 例、双端 type-check 全绿）：README §4.2/§4.4 补级联
  指针；changelog 补齐批次 A2/B/C/D 记录；`AARC.Diff.Test` 补链/scopes/
  spread/priority 新字段 diff 用例（`Diff_Object_LeveledChainFields_`
  `RecordsChanges`）。功能完整落地；§9 残余开放问题（支线链生效、线/组级
  参数编辑入口、级联预览显示实际认领者）留待后续按真实需求启动。

- **批次 C 追加（线/组级参数编辑入口）** ✅ 已实施（2026-11-10；全量单测
  1538 例与双端 type-check 全绿）：§9.4 遗留的 UI 项落地——共享组件
  `StaStyleUnitParamsEditor.vue`（**Prompt 弹窗式**参数表单——2026-11-13 由
  内嵌折叠式改为与全局"参数"弹窗一致的交互：入口按钮 + 已设置计数，弹窗内
  表单 + 全部恢复默认 + 完成；写回剪空 + 防抖重绘不变，
  LineOptions/LineGroupConfig 的"车站样式"区块内嵌）；cascadeDescribe 新增
  纯函数 `staStyleLeveledParamDecls`（逐层截断的声明并集，global 作用域
  过滤、同名合并链序优先）与 `staStyleParamFallbacksOf`（fallback = 下层
  单元值 ?? 全局 ?? 默认）；点级参数表单 fallback 升级为分层决议
  （归属线 ?? 归属组 ?? 全局 ?? 默认，label 改"跟随上级"）。线级表单
  fallback 传所属组的 staStyleParams；支线/地形线不渲染入口。
  `staStyleCascadeDescribe.test.ts` 补 2 例。
- **去重规则修订（跨级去重改为 key + scope 配置签名）** ✅ 已实施
  （2026-11-11；全量单测 1548 例与双端 type-check 全绿）：原"按 key 跨级
  去重"会把低级链上同一样式的不同 scope 配置吞掉——全局挂 X 全勾选、组级
  挂 X 取消"单线站"时，组的单线站落到内置兜底而非全局的 X。修订后去重键
  为 `key|scope 签名`（`scope.ts` 新增 `staScopeDedupSig`；`ResolvedStaStyleEntry`
  新增 `dedupKey`；`resolveStaStyleList`/`cascade.ts` 合并/prepend/finalize
  与 `cascadeRuntime.ts` prepend 的 seen 一律改用 dedupKey），同 key 不同
  scope 的条目在级联中并存，高级顺延可落到低级同一样式；同 key 同 scope
  仍只留最高级，级内重复跳过语义不变。`staStyleLeveledChain.test.ts` 补
  3 例（用户场景回归 / 同 scope 仍去重 / 团合并复合键）。设计依据见
  §4.1 修订后的"跨级去重"子弹。
- **参数跟随认领修订（各级参数只作用于该级链认领的类别）** ✅ 已实施
  （2026-11-13；全量单测 1555 例与双端 type-check 全绿）：去重修订暴露的
  接缝——参数预合并（点 > 线 > 组逐键覆盖）原本不感知认领，低级同一样式
  接管高级取消勾选的类别时仍吃高级参数。修订后
  `mergeLeveledStaStyleParams(pt, category)` 按渲染单元类别过滤各层
  （`owner.ts` 新增 `levelClaimsCategory`：未设链 = 全认领，设链看
  'default' 截断前有无 scope 允许该类别的条目；点/线/组三层同规则）；
  `collectPointInfo` 传点自身类别，`collectClusterInfo` 成员表按 'cluster'
  重过滤；团外层指纹同口径；ownerCache 签名补 scopes 引用。拍板见 §9.4
  补充拍板。`staStyleLeveledParams.test.ts` 补 7 例（用户场景 / 未设链
  不推翻 / 链内后续条目认领 / default 截断 / 点级链取消 / 缓存失效 /
  团级重过滤）。**本次修订已作废（2026-12-07），见下条**。
- **取消"参数跟随认领"静态近似、改参数恒参与合并（tagStyle 口径）** ✅
  已实施（2026-12-07；全量单测与双端 type-check 全绿）：静态近似在跨类别
  接管（传染）场景结构性误伤——按"单元自身类别"推断绘制者，而传染让
  绘制者来自另一类别，实际在画的样式拿不到本层参数。改动：
  `mergeLeveledStaStyleParams` 删除 `category` 形参与三处
  `levelClaimsCategory` 过滤（函数本体随调用方消失一并删除），
  `collectPointInfo`/`collectClusterInfo`/团外层指纹三处调用点不再传类别；
  认领只影响绘制归属，参数可达性恢复。**存量存档渲染可能变化**（此前被
  过滤的层参数开始生效），属修复意图内的行为修正。复现测试先行落地
  （2 例 it.fails），修复后翻转为普通 it；原"参数跟随认领"组 7 例按
  新语义改写。拍板作废说明见 §9.4 拍板 3。

依赖：A → B → C → D（B 完成即功能可用，C 是可用性补齐）；A2 已随 A 之后、
B 之前落地（只需 A 的归属查询机制；其指纹改动先于 B 的指纹重接，避免同段
代码两轮返工）。
