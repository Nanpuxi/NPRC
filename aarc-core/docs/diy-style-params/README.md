# 自定义样式参数（style params）：设计方案

> 状态：批次 A（机制层 + 存储 + 签名参数位，§7）已落地（2026-11-02）：
> `recordCanvas/params.ts`（StyleParamDecl/StyleParamValue 类型 +
> validateStyleParamDecls 逐项降级校验 + resolveStyleParams 三层决议 +
> stripStyleParamValues 摊平，单测 `tests/unit/cvs/recordCanvasParams.test.ts`
> 15 例）；存档字段 `ControlPoint.staStyleParams`/`TextTag.tagStyleParams` 与
> config 字段 `staStyleParams`/`tagStyleParams`（configDefault `{}` 兜底）；
> staStyle 侧 `StaPointInfo.styleParams`（collect 收集、strip 摊平进签名）、
> pointStamp/clusterStamp/linkStamp 增决议参数位、`SandboxedStaStyle.effectiveParams`
> 决议接线；tagStyle 侧 `stripTagInfo` 携带 tagStyleParams、`tagStamp` 增链级
> 决议参数位（`resolveTagChainParams`）、`SandboxedTagStyle.effectiveParams` +
> unitStamp 接线。
> 批次 B（沙箱协议 + 失效接线，§7）已落地（2026-11-02）：styleMeta 握手携带
> `params` 声明并经 validateStyleParamDecls 逐项降级挂上实例 `paramDecls`；
> epilogue 各批量入口（drawPoints/drawClusters/drawLinks/drawTags/styleMetas）
> 增加与 infos 对齐的 paramsList，逐单元作为脚本方法末位参数透传；
> pointMetaStamp/clusterMetaStamp/tagInfoStamp 与 peekPointClaim/peekTagClaim
> 口径含本样式决议 params；clusterCvsWorker 外层指纹追加链全局参数签名 +
> 全部成员点 staStyleParams，pointLinkCvsWorker 指纹追加链全局参数签名
> （staStyle/chain.ts 新增 `resolveStaChainParams`）；recordStaStyleSamples/
> recordTagStyleSamples 与两个 lab 驱动以声明默认值构造 paramsList，lab 报告
> 新增 paramErrors（坏声明 = 测试红）。沙箱测试补齐（sandboxStaStyle +5 例 /
> tagStyleSandbox +3 例），全量单测与 type-check 全绿。
> 批次 C（全局参数 UI）与批次 D（单元级参数 UI，§7）已落地（2026-11-02）：
> 共享表单 `components/sidebars/configs/shared/StyleParamsForm.vue`（五型控件、
> 行级"已设置"标记与恢复按钮，values 为本层值、fallbacks 为下一层决议值）；
> spec 增 `paramDeclsOf`/`paramsOf`/`setParams` 三回调，链编辑器
> StyleScriptResourceConfig 链条目加"参数"按钮与弹窗（有 scope!=='unit' 声明
> 才显示），Sta/Tag 两个薄壳接线 config 全局 map 与注册表；单元级 UI 落在
> ControlPointOptions"车站样式参数"区块（链并集 scope!=='global'，同名链序
> 优先，fallback="跟随全局"，写 `pt.staStyleParams`）与 TextTagOptions"标签
> 样式参数"区块（同构，写 `tag.tagStyleParams`）；改动即写、重绘经
> `debounce(envStore.rerender([],[]), 500)`。type-check 与单测全绿。
> 批次 E（文档与收尾，§7）已落地（2026-11-02）：两份 agent-brief 新增
> §8"样式参数"作者契约章节；两份主 README 状态块补本文档指针，
> diy-sta-style/changelog.md 追加修订记录；AARC.Diff.Test 补存档参数字段
> diff 用例（183 例全绿）。
> 已拍板（2026-11-02）：string 类型进 v1；全局值用 config 并行 map（不动链
> `string[]`）；点级 UI 取链上声明并集（不做认领过滤）。
> 增量（2026-11-03，团内唯一参数 clusterUnique）：声明新增 `clusterUnique`
> （缺省 true = 团内唯一）；唯一参数的团级/团 meta 决议由宿主经
> `resolveClusterStyleParams` 聚合成员点覆盖（首个有效值 ?? 全局 ?? 默认，
> sandboxHost `clusterEffectiveParams`），显式 false 维持脚本聚合契约。
> 机制层单测 +5 例（clusterUnique 校验 1 + resolveClusterStyleParams 4）、沙箱
> 集成 +1 例（drawCluster 决议聚合成员覆盖），全量单测与 type-check 全绿。
> 覆盖范围：**车站样式（staStyle）与文字标签样式（tagStyle）共用同一套参数机制**。
> 前置阅读：[../diy/README.md](../diy/README.md)（四类扩展的公共机制总览）、
> [../diy-sta-style/README.md](../diy-sta-style/README.md)（渲染解耦总设计）、
> [../diy-sta-style/sandbox.md](../diy-sta-style/sandbox.md)（沙箱集成）、
> [../diy-tag-style/README.md](../diy-tag-style/README.md)（tagStyle 差异与复用面）。
> 目标读者：后续实现该功能的开发者。

## 1. 需求与目标

允许样式脚本**声明参数**（静态声明，随样式注册传达），并允许用户通过 UI 修改参数值：

- **全局值**：对整条样式链中的某个样式生效（存档级）；
- **单元级覆盖**：对单个渲染单元生效——staStyle 为**单个控制点**，tagStyle 为**单条文字标签**；
- 脚本在绘制/ meta 时收到**决议后的参数值**，据此改变渲染行为。

约束（继承自两套样式体系的既有硬约束）：

1. 脚本必须是 info + frame + params 的**纯函数**，录制模型不变：参数是录制输入，
   参数变化 = 签名失配 = 重录，与"签名变化才执行脚本"的机制同频。
2. 参数值必须可结构化克隆（进出沙箱）、可 JSON 序列化（进签名/存档/diff），
   只能是 JSON 标量。
3. 第一版不改变任何现有行为：未声明参数的样式（含全部存量脚本）渲染逐像素不变。
4. 后端零改动：参数声明随脚本（code）走，资源上传/数据源/收藏体系不变。

## 2. 现状关键事实（设计的出发点）

- **录制缓存挂签名**：staStyle 点/团/链接三级缓存在 `SandboxedStaStyle` 内部，
  stamp = `JSON.stringify([stripXxxInfo(info), frame])`
  （`staStyle/sandboxHost.ts:296-343`）；tagStyle 为 `tagStamp`
  （`tagStyle/collect.ts:151`）。**凡进入 strip 结果或 frame 的内容变化都会自动
  触发重录**——这是参数失效机制的抓手。
- **团级另有外层录制指纹**：`clusterCvsWorker.ensureClusterRecordings` 的指纹 =
  palette + transparentMode + exporting + style.id + recVersion
  （`clusterCvsWorker.ts:345-355`）。点/链接两级无外层缓存（worker 每帧直调
  `style.drawPoint`/`style.drawLink`，失效完全靠沙箱内部 stamp）。
- **样式链共享 info**：链上首个样式 defer 时，**同一份 info** 经 deferTarget 传给
  下一个样式（`chain.ts`）。各子样式有自己的参数声明与全局值，因此
  **参数决议必须在每个样式实例内部做，不能在 collect 阶段做**。
- **静态声明有现成通道**：`clusterZOrder` 已示范——脚本在 register 对象上声明，
  经 `styleMeta` 握手回传宿主，校验后挂在样式实例上
  （`staStyle/sandboxHost.ts:910-942`）。参数声明走同一通道。
- **链是 `string[]`**：`config.staStyleChain` / `config.tagStyleChain` 元素为注册表
  key（资源化后为派生 key `res:{条目id}`），链解析去重（同一 key 至多出现一次，
  `chain.ts:96-108`）——因此"按 key 存参数值"无歧义。
- **meta 与录制分离缓存**：meta stamp 只含 info（`pointMetaStamp`/`tagInfoStamp`），
  认领探针 `peekPointClaim`/`peekTagClaim` 的新鲜度同口径。参数若影响 meta 或
  defer/none 决策，这两个口径都必须把参数纳入。
- **机制层已下沉**：`cvs/recordCanvas/` 是 sta/tag 共享的领域无关层
  （diy-tag-style §4.1 批次 A）。参数机制同属领域无关，应落在此处。

## 3. 核心设计

### 3.1 参数声明（脚本侧，静态）

脚本在 register 的样式对象上声明 `params` 数组：

```js
register('staStyle', {
    id: 'hub-badge',
    displayName: '枢纽角标',
    params: [
        { name: 'badgeColor', label: '角标颜色', type: 'color', default: '#e02020' },
        { name: 'badgeSize',  label: '角标尺寸', type: 'number', default: 6,
          min: 0, max: 30, step: 0.5 },
        { name: 'showRing',   label: '显示圆环', type: 'boolean', default: true },
        { name: 'ringStyle',  label: '圆环线型', type: 'enum', default: 'solid',
          options: [
              { value: 'solid',  label: '实线' },
              { value: 'dashed', label: '虚线' }
          ] },
        { name: 'glow', label: '发光（仅全局）', type: 'boolean',
          default: false, scope: 'global' },
    ],
    drawPoint(info, ctx, frame, params) { /* params.badgeColor … */ },
    // …
})
```

声明 schema（v1 四种类型，均为 JSON 标量）：

```ts
type StyleParamValue = number | boolean | string

type StyleParamDecl = {
    name: string                 // 参数键（建议 /^[a-zA-Z][a-zA-Z0-9_]*$/，全样式内唯一）
    label?: string               // UI 显示名；缺省用 name
    description?: string         // UI 悬停/辅助说明
    /** 作用域：global=仅全局可设；unit=仅单元级可设；both（缺省）= 全局可设 + 单元级可覆盖 */
    scope?: 'global' | 'unit' | 'both'
    /** 团内语义（staStyle 专用；tagStyle 无团概念，忽略）：
     *  true（缺省）= 团内唯一——宿主团级决议自动聚合成员点覆盖；
     *  false = 团内可不同——成员差异由脚本自行聚合（需显式，语义为创作者契约） */
    clusterUnique?: boolean
} & (
    | { type: 'number', default: number, min?: number, max?: number, step?: number }
    | { type: 'boolean', default: boolean }
    | { type: 'color', default: string }              // UI 给取色器；值为 '#rrggbb' 等字符串
    | { type: 'enum', default: string, options: { value: string, label?: string }[] }
    | { type: 'string', default: string, maxLength?: number }   // 自由文本（上限
                                                               // STYLE_PARAM_STRING_MAX=1000）
)
```

设计要点：

- **声明即文档**：UI 表单完全由声明生成，脚本作者不需要写任何 UI。
- **default 必填**：决议链的最后一环，保证脚本永远拿到类型正确的值。
- `scope: 'unit'` 的参数没有全局值存储位置，全局 UI 不展示；其"全局缺省"即
  声明的 default。
- **`clusterUnique`（2026-11-03，staStyle 团级语义）**：缺省 `true`（团内唯一），
  宿主在 `drawCluster`/团 meta 的决议里自动聚合——`成员点覆盖中首个有效值
  （collect 稳定序）?? 全局值 ?? 声明默认`（`resolveClusterStyleParams`），
  用户编辑任一成员全团一致跟随，成员关系变化天然适配，零写入放大（不动存档/
  undo/协作 op）；`false`（显式可不同）维持 v1 语义：团级 params 只看全局值，
  成员原始覆盖经 `info.pts[i].styleParams` 交脚本聚合，聚合语义为创作者契约
  并写进样式 description。旧宿主不认识该字段 → 忽略 → 团级只响应全局值，优雅
  降级。链接级恒只看全局值（端点覆盖不聚合，v1 语义）。
- 防滥用上限（校验器强制）：声明条数 ≤ 64、参数名/选项值 ≤ 64 字符、
  label ≤ 200 / description ≤ 2000 字符、enum 选项 ≤ 64 项。

### 3.2 参数值的存储与三层决议

决议顺序（高优先级覆盖低优先级）：

```
staStyle：  点 ?? 线 ?? 组（单元级覆盖，存档对象上）  ??  全局值（config）  ??  声明默认值
tagStyle：  标签 ?? 线 ?? 组（2026-11-29 级联批次 G 起，仅 forId 标签有线/组层）  ??  全局值  ??  声明默认值
```

| 层 | staStyle | tagStyle |
|---|---|---|
| 全局 | `config.staStyleParams?: Record<string /*注册表key*/, Record<string, StyleParamValue>>` | `config.tagStyleParams?`（同构） |
| 单元级 | `ControlPoint.staStyleParams?: Record<string, StyleParamValue>` | `TextTag.tagStyleParams?: Record<string, StyleParamValue>` |
| 线路级 | `Line.staStyleParams?` | `Line.tagStyleParams?`（2026-11-29） |
| 线路组级 | `LineGroup.staStyleParams?`（含 `config.lineGroupDefault.staStyleParams?`） | `LineGroup.tagStyleParams?`（含 `config.lineGroupDefault.tagStyleParams?`，2026-11-29） |

tagStyle 侧分层说明（[../diy-tag-style/README.md](../diy-tag-style/README.md) §7）：
线/组层取 forId 归属线路/线路组（支线跟随主线；未指派组 = 默认分组），
与链正交（不设链设参数同样生效）；预合并不做 memo（参数编辑器原地改值
当帧可见）；无 staStyle 的"参数跟随认领"类别过滤（标签链无 scope）。

要点：

- **不动 `staStyleChain`/`tagStyleChain` 的 `string[]` 形状**。备选方案是把链元素
  改为 `{ id, params? }` 对象——数据建模更内聚，但要动链解析、链编辑 UI、
  相关测试与存档升级，且链去重语义已保证 key 唯一，并行 map 表达能力等价。
  并行 map 是纯增量字段，旧存档/协作对端零迁移成本。
- 全局 map 以**注册表 key**（`res:{条目id}`）而非脚本自报 id 为键，与链元素同源，
  脚本改名/撞名不影响已设值。
- 样式从链中移除后其全局值**留存不删**（重新加回时恢复；孤儿数据无害，
  属文档化行为，不做 GC）。
- 单元级值按**参数名**键控、不按样式隔离：链上多个样式声明同名参数时共享同一
  覆盖值（类比 CSS 自定义属性）。这是刻意设计——同名参数通常语义相同
  （如 `size`），用户不希望逐样式重设；文档需向作者说明"参数名是跨样式的
  公共词表，取名应表意"。
- **默认值不写回存储**：决议时填充。脚本更新改了 default，下次决议自动生效
  （旧存档无迁移）。
- **决议时校验/钳制**（批次 A 落地语义）：某层的值**类型无效**（number 收到
  字符串/NaN、boolean 收到非布尔、enum 值不在 options 内等）视为**该层未设置**，
  落到下一层；number 有效但越界则钳到 [min,max]；string 超长截断到
  maxLength（缺省 1000）；color 只做"必须是字符串"的弱校验（渲染层对非法色值
  本就宽容）。未声明的键一律丢弃——**脚本只会收到自己声明过的键**。

### 3.3 脚本 API（作者侧）

所有样式入口新增**末位参数** `params`（已决议、含默认值、只含声明过的键）：

```ts
// staStyle
drawPoint(info, ctx, frame, params)
drawCluster(info, layers, frame, params)
drawLink(info, layers, frame, params)
meta(info, params)                     // meta 原无 frame，params 作为第 2 参

// tagStyle
drawTag(info, ctx, frame, params)
meta(info, params)
```

> **宿主侧 TS 接口不变**（批次 A 已按此落地）：`StationStyle`/`TagStyle` 的
> draw/meta 签名不加参数——决议在每个 Sandboxed 样式实例内部完成（§3.4），
> `params` 只出现在**脚本侧 API**（epilogue 逐单元透传，批次 B 接线）。
> 宿主侧接口只新增 `paramDecls` 字段（握手声明，供 UI 与决议使用）。

- **`info.styleParams`**：单元级**原始覆盖记录**（未按声明过滤、未合并），
  staStyle 进 `StaPointInfo`、tagStyle 经 `TagInfo.tag.tagStyleParams` 本就随
  tag 本体传入。主要用途是**团级聚合**：`drawCluster`/`drawLink` 收到的 `params`
  只有全局决议值（团/链接没有存储实体，单元级覆盖不直接作用于它们，见 §5.3），
  想在团级响应成员点参数的脚本可自行读 `info.pts[i].styleParams` 实现聚合。
- **兼容性**：
  - 旧脚本（无 params 声明）：宿主传 `{}` 或不传，行为逐像素不变。
  - 新脚本跑在旧宿主（用户把样式分享给旧版实例）：`params` 为 `undefined`，
    作者应写 `params?.badgeSize ?? 6`——agent-brief 需明确此纪律。
- `params` 是**冻结的纯数据**（沙箱内是结构化克隆产物），脚本改它没有意义。

### 3.4 生效参数在宿主侧的决议位置

每个样式实例内部决议（不在 collect、不在 chain）：

```ts
// recordCanvas/params.ts（新增，领域无关，sta/tag 共用）
function resolveStyleParams(
    decls: StyleParamDecl[] | undefined,
    globalValues: Record<string, StyleParamValue> | undefined,   // config 里按 key 取
    unitValues: Record<string, StyleParamValue> | undefined      // info.styleParams / tag.tagStyleParams
): Record<string, StyleParamValue>
```

- `SandboxedStaStyle`/`SandboxedTagStyle` 在 draw/meta 入口调用：全局值按自己的
  注册表 key（`this.id`）从 configStore 读，单元级值从当前 info 取。
- 链 defer 下传时下一个样式用自己的声明与全局值重新决议——天然满足
  §2"决议必须在样式实例内部"的约束，`chain.ts` 本体几乎不用改。
- 内置 default 样式无 `paramDecls`，恒 `{}`，零开销、行为不变。
- 进程内（非沙箱）样式若要支持参数，实现同一接口即可（`paramDecls` 字段 +
  调用同一 resolve 函数），v1 无此类样式。

## 4. 缓存与失效：改动点清单（本设计的核心工程量）

原则：**参数是录制输入，必须进入录制签名；漏进任何一层签名 = 参数改了不重录 = 陈旧渲染**。

### 4.1 staStyle 沙箱内部 stamp（`staStyle/sandboxHost.ts`）

| stamp | 原状 | 改动 | 状态 |
|---|---|---|---|
| `pointStamp`/`linkStamp` | `JSON([stripInfo, frame])` | 追加决议后 params（全局+单元合并结果） | ✅ 批次 A（含 draw 入口的 effectiveParams 接线与 pending 携带） |
| `clusterStamp` | `JSON([stripped cluster, frame])` | 同上（团级 = 全局决议值；成员点原始覆盖经 `pts` 的 strip 已自然进入） | ✅ 批次 A |
| `pointMetaStamp`/`clusterMetaStamp` | 仅 stripped info | meta 现在依赖 params → 追加**该样式**的决议 params | ✅ 批次 B |
| `peekPointClaim` 新鲜度（infoStamp） | 仅 stripped info | 脚本可按 params 决定 defer/none → 同口径追加决议 params | ✅ 批次 B |

`stripPointInfo` 需拷贝新增的 `styleParams` 字段（注意该文件顶部的"字段必须扁平"
警告——`styleParams` 是嵌套对象，浅拷贝会带上响应式 Proxy，**strip 时必须深拷贝/
逐键摊平**，这是本功能最容易踩的坑，与 ColorRef 注释（types.ts:60-63）同类）。
✅ 批次 A 已实施：摊平函数 `stripStyleParamValues` 落在共享层
（`recordCanvas/params.ts`），sta/tag 两侧 strip 共用。

### 4.2 外层录制指纹（`clusterCvsWorker.ts:345-355` 与 `pointLinkCvsWorker.ts:118-143`）

外层指纹不变化时根本不会调用样式，沙箱内部 stamp 失效机制不会被触及。
**团与链接都有外层缓存**（2026-11-02 批次 A 实施时修正：链接并非"每帧直调"，
pointLinkCvsWorker 有 linkCache + recFingerprint，与团级同构）。两处指纹都须追加：

- 当前生效链的**全局参数签名**（链上各样式 key → 其全局值 JSON）；
- 团级另需**全部控制点的 `staStyleParams`**（团录制可经 `info.pts[i].styleParams`
  被成员参数影响；序列化稀疏 override，点数级开销可接受。另一做法是把该字段
  纳入 `signatureChanged`——侵入几何签名，不推荐）。链接只看全局值，不需要
  端点参数项。

点级（`pointCvsWorker`）无外层缓存，每帧直调样式，仅靠沙箱内部 stamp 失效即可，
**不需要**类似改动。tagStyle 的外层签名（recCache 的 `tagStamp`）已在批次 A
接入链级决议参数（`resolveTagChainParams`，见 §4.3）。

### 4.3 tagStyle（`tagStyle/collect.ts`、`recCache.ts`、`sandboxHost.ts`）

- `TagInfo.tag` 是存档对象本体，`stripTagInfo` 逐字段拷贝——新增
  `tagStyleParams` 字段的拷贝（同样需摊平去 Proxy）。✅ 批次 A
- `tagStamp` 追加决议 params（链各级逐子样式决议的数组，`resolveTagChainParams`）；
  ✅ 批次 A。`tagInfoStamp`（meta/认领口径）同步追加——✅ 批次 B。
- `SandboxedTagStyle` 的缓存/stamp 使用点照 4.1 同样处理（unitStamp 追加
  effectiveParams 决议结果）。✅ 批次 A

### 4.4 重绘触发

参数 UI 改值后沿用现有约定调 `envStore.rerender([], [])`（与 ColorsConfig 等
面板一致）。参数变化 → stamp/指纹失配 → 重录（沙箱样式异步到达经
recVersion/onUpdate 触发二次重绘，机制现成）。

## 5. 各子系统设计细节

### 5.1 沙箱协议（prelude/epilogue + 握手）

- **握手**：`staStyleHost.styleMeta` / `tagStyleHost.styleMeta` 返回值增加
  `params` 字段。宿主校验（`recordCanvas/params.ts` 的
  `validateStyleParamDecls`）：数组、name 合法且唯一、type 白名单、default 与
  type 匹配、number 的 min/max/step 有限、enum 的 options 非空且值唯一。
  非法处理沿用 clusterZOrder 先例：**逐项 warn + 丢弃，非致命**（参数是增强，
  不应拖垮整个样式）。
- **批量入口**：`drawPoints`/`drawClusters`/`drawLinks`/`drawTags`/`styleMetas`
  增加与 infos 对齐的 `paramsList` 参数；epilogue 逐单元把
  `paramsList[i]` 作为末位参数传给脚本方法。
- `createSandboxedStaStyle`/`createSandboxedTagStyle` 握手后把校验过的声明挂在
  实例上（`readonly paramDecls?: StyleParamDecl[]`），供 UI 与决议使用。
- `recordStaStyleSamples`/`recordTagStyleSamples`（lab/头像）拿不到用户配置，
  一律用**声明默认值**构造 paramsList。

### 5.2 UI：全局参数（链编辑器）

`components/sidebars/configs/shared/StyleScriptResourceConfig.vue` 的链条目行
（`:368-377`）新增"参数"按钮：

- 仅当该 key 对应样式已加载且 `paramDecls` 非空（过滤 scope !== 'unit' 后）时显示；
- 点击弹出参数表单（新增共享组件，按声明生成：number→数字输入/滑杆、
  boolean→开关、color→取色器、enum→下拉），读写
  `config.staStyleParams[key]` / `config.tagStyleParams[key]`；
- spec（`styleScriptResourceConfig.ts`）增加：`paramsOf(key)` /
  `setParams(key, values)` / `paramDeclsOf(key)` 三个回调，两个薄壳
  （`StaStylesConfig.vue`/`TagStylesConfig.vue`）各自接线 config 字段与注册表；
- 表单提供"重置为默认"（清空该 key 的用户值 = 回到声明默认值）；
- 每次修改后 `envStore.rerender([], [])`（可沿用现有面板的 debounce 模式）。

### 5.3 UI：单元级参数

- **staStyle**：`components/sidebars/options/ControlPointOptions.vue` 新增
  "车站样式参数"区块——列出当前链上所有 `scope !== 'global'` 的声明（并集，
  同名合并），读写 `pt.staStyleParams`。显示语义提示"覆盖全局值"。区块默认
  折叠（2026-11-03）：折叠态只显示本点已设置的参数行，全部未设置时收成
  "展开"入口（切换编辑目标时复位折叠）。参数行以徽标标注团内语义（
  `clusterUnique !== false` 显示"团内唯一"、显式 `false` 显示"团内可不同"），
  staStyle 侧全部参数表单（点级面板/链参数弹窗/画廊页）统一开启，tagStyle
  无团概念不标注。
- **tagStyle**：标签编辑面板（`components/TextTagEdit.vue` 及其宿主）同构，
  读写 `tag.tagStyleParams`。
- 并集 vs 按认领过滤：认领状态（peekClaim）是渲染期缓存，编辑面板拿不到可靠
  快照，**v1 取并集**并在文档注明；用户给未被认领的点设参数只是不生效，无害。
- 团/链接不提供单元级参数 UI（无存储实体）。`drawCluster`/团 meta 的 params
  由 **`clusterUnique` 声明**决定来源（2026-11-03）：`true`（缺省，团内唯一）
  由宿主聚合成员点覆盖（编辑任一成员全团一致跟随，用户无感知、零困惑）；
  `false`（显式可不同）只看全局值，成员差异是脚本的聚合契约——用户侧提示仅
  适用于此类参数：**如果有车站团渲染且其会被自定义参数影响，需要向创作者确认
  如何聚合**（语义应写进样式 description，见 diy-sta-style agent-brief §8）。
  点级参数面板对团内唯一参数给出团内设置警告：本点所在团中仅一个成员有值时，
  其余成员的该项提示"车站团内其他点已设置过该项"；多个成员同时有值时，所有
  有值成员提示多点冲突（渲染取首个有效值）。

### 5.4 存档、协作与 diff

- 新增字段全部为可选：`ConfigInSave` 两 map、`ControlPoint.staStyleParams`、
  `TextTag.tagStyleParams`。`configStore` 默认值给 `{}`（或缺省 undefined，
  决议层容忍）。
- **AARC.Diff**：普通新增可选字段，预期走通用对象 diff 无碍（`Record<string, …>`
  嵌套 map 有 `staNumberPerLine: Record<number, string>` 的先例）；落地时在
  Diff.Test 补一条参数字段的用例验证。
- **协作**：config 与点/标签变更走既有 op 捕获与同步路径，无需新 op 类型；
  opSummary 文案可后续补充（v1 复用通用文案）。
- 存档升级：全部为可选字段，`saveNormalize` 无需强制填默认值（保持缺省即
  空参数）。如果 normalize 有"补齐 config 键"的惯例则按惯例处理。
- **后端零改动**：参数声明在脚本 code 内，资源上传 JSON 包装不变，
  `UserFileType` 不变，不需要重新生成 ts 客户端。

### 5.5 lab、画廊与头像

- lab 驱动（`staStyleLabDriver`/`tagStyleLabDriver`）经真实 prelude/epilogue
  录制：paramsList 全部用声明默认值构造，**声明校验器同步进 lab**（坏声明 =
  测试红，作者创作期即可发现）。
- node lab 驱动（`staStyleLabDriver`/`tagStyleLabDriver`）与资源头像/上传缩略图
  以默认参数渲染；**两个画廊页（`#/StaStyleLab`/`#/TagStyleLab`）有参数调整
  面板**（2026-11-03，复用共享表单 `StyleParamsForm`，显示声明默认值，调整值
  按样式文件持久化于 localStorage 仅供预览）：头像/原子样例模式经
  `recordStaStyleSamples`/`recordTagStyleSamples` 新增的 `paramsOverride`
  末位参直通一次性录制，实战模式写入 config 全局层（`staStyleParams`/
  `tagStyleParams`）+ 单元层（控制点 `staStyleParams`/标签 `tagStyleParams`），
  走编辑器同一决议/失效路径；两个录制函数与 `drawStaStyleAvatar`/
  `drawTagStyleAvatar` 不传 override 时行为与 v1 一致。
  `staStyleLab/styles/*.json`、`tagStyleLab/styles/*.json` 条目格式不变
  （声明在 code 里）。后续可选增强：条目级 `paramsOverride` 让 node lab 出
  多组参数变体图——v2 评估。
- 写作文档（两份 agent-brief）需要新增"参数"章节：声明 schema、
  `params` 末位参数、`info.styleParams`、团/链接只有全局值、新旧宿主兼容纪律。

## 6. 改动范围清单

### 6.1 aarc-core（机制与渲染）

| 文件 | 改动 | 状态 |
|---|---|---|
| `src/models/cvs/recordCanvas/params.ts`（新增） | `StyleParamDecl`/`StyleParamValue`/`StyleParamValues` 类型、`validateStyleParamDecls`、`resolveStyleParams`、`stripStyleParamValues` | ✅ 批次 A |
| `src/models/save.ts` | `ControlPoint.staStyleParams`、`TextTag.tagStyleParams` 可选字段 | ✅ 批次 A |
| `src/models/config.ts` / `stores/configStore.ts` | `staStyleParams`/`tagStyleParams` 两 map（必填 + configDefault `{}` 兜底） | ✅ 批次 A |
| `src/models/cvs/staStyle/types.ts` | `StaPointInfo.styleParams`、`StationStyle.paramDecls`（宿主侧 draw/meta 签名**不变**，见 §3.3） | ✅ 批次 A |
| `src/models/cvs/staStyle/collect.ts` | 收集 `pt.staStyleParams` 进 info | ✅ 批次 A |
| `src/models/cvs/staStyle/sandboxHost.ts` | strip 摊平新字段（去 Proxy）、录制 stamp 加决议参数位、effectiveParams；批次 B：epilogue 参数透传、握手声明校验、meta/claim stamp | 录制侧 ✅ 批次 A；协议侧 ✅ 批次 B |
| `src/models/cvs/workers/clusterCvsWorker.ts` | 外层录制指纹追加全局参数签名 + 全部点 staStyleParams | ✅ 批次 B |
| `src/models/cvs/workers/pointLinkCvsWorker.ts` | 外层录制指纹（recFingerprint）追加全局参数签名（批次 A 实施时发现链接也有外层缓存，见 §4.2） | ✅ 批次 B |
| `src/models/cvs/tagStyle/`（types/collect/recCache/sandboxHost/chain） | 与 staStyle 同构的全部改动（含 `resolveTagChainParams` 链级决议） | 签名侧 ✅ 批次 A；协议侧 ✅ 批次 B |
| `src/models/cvs/workers/pointCvsWorker.ts` / `textTagCvsWorker.ts` | 调用点透传（如签名变化需要）；预期改动极小 | ✅ 批次 B 实测**无需改动**（点级逐帧走沙箱内部 stamp；tag 外层 tagStamp 已于批次 A 含链级决议参数） |

### 6.2 aarc-core（UI）

| 文件 | 改动 | 状态 |
|---|---|---|
| `components/sidebars/configs/shared/styleScriptResourceConfig.ts` | spec 增 params 三回调 | ✅ 批次 C |
| `components/sidebars/configs/shared/StyleScriptResourceConfig.vue` | 链条目"参数"按钮 + 表单弹窗 | ✅ 批次 C |
| `components/sidebars/configs/shared/StyleParamsForm.vue`（新增） | 按声明生成的参数表单（sta/tag 共用） | ✅ 批次 C |
| `components/sidebars/configs/StaStylesConfig.vue` / `TagStylesConfig.vue` | 接线 config 字段与注册表 | ✅ 批次 C |
| `components/sidebars/options/ControlPointOptions.vue` | 点级参数区块 | ✅ 批次 D |
| `components/sidebars/options/TextTagOptions.vue` | 标签级参数区块 | ✅ 批次 D |

### 6.3 测试

- 新增 `src/tests/unit/cvs/styleParams.test.ts`（或并入 recordCanvas 测试）：
  声明校验全分支、resolve 三层优先级与钳制、未声明键丢弃。
  ✅ 批次 A（`recordCanvasParams.test.ts`，15 例）。
- `sandboxStaStyle.test.ts` / `tagStyleSandbox.test.ts` 增例：握手声明透传与
  非法声明降级、params 到达脚本（真实 prelude/epilogue eval）、参数变化 →
  stamp 失配重录、点级覆盖优先、meta/claim 口径含 params。✅ 批次 B（+5/+3 例）。
- `staStyleChain`/`recCache` 相关：链 defer 时各子样式用各自参数决议。
  （机制已在 `resolveTagChainParams`/`resolveStaChainParams`，专项用例后续补）
- clusterCvsWorker：参数变化 → 外层指纹失配 → 重录。（指纹拼接逻辑已接线，
  专项用例后续补）
- `AARC.Diff.Test`：新存档字段 diff 用例（C# 侧一条即可）。
  ✅ 批次 E（`DiffGeneratorObjectTests.Diff_Object_StyleParamsFields_RecordsChanges`）。

### 6.4 文档

- 本文档（新增）。✅
- `docs/diy-sta-style/authoring/agent-brief.md`、
  `docs/diy-tag-style/authoring/agent-brief.md`：新增参数章节（作者契约）。
  ✅ 批次 E（两份各新增 §8"样式参数"）。
- `docs/diy-sta-style/README.md`、`docs/diy-tag-style/README.md`：在接口/实施
  状态处补参数指针；changelog 记录实施批次。
  ✅ 批次 E（两份主 README 状态块补指针；diy-sta-style/changelog.md 追加
  2026-11-02 修订记录）。

### 6.5 不改动的部分

- 后端（AARC.WebApi）、ts 客户端、aarc-web 薄壳、aarc-tauri：零改动
  （UI 组件全在 aarc-core；资源体系不变）。
- `@aurouscia/sandbox-runner`：协议改动全在 prelude/epilogue 拼接层，包本身不动。

## 7. 推荐实施步骤

**批次 A（机制层 + 存储，行为不变）** ✅ 已实施（2026-11-02，范围见文首状态注记；
既有全量单测与 type-check 全绿）
1. `recordCanvas/params.ts`：类型/校验/决议/摊平 + 单测（15 例）。
2. `save.ts`/`config.ts`/`configStore.ts` 新字段（save 侧可选字段直传，
   无需 normalize；config 侧必填 + configDefault 兜底）。
3. sta/tag 两侧 collect/strip 携带单元级原始值（去 Proxy 摊平）；stamp 加
   params 位并接入决议（paramDecls 未接线恒空 → 恒 `{}`，行为不变）。
4. 偏差说明：链接的外层缓存在实施时才被发现（§4.2）；宿主侧 TS 接口未加
   params 参数（§3.3）。

**批次 B（沙箱协议 + 失效接线）** ✅ 已实施（2026-11-02，范围见文首状态注记；
全量单测与 type-check 全绿）
1. styleMeta 握手带声明 + 校验（逐项 warn 降级）；实例暴露 `paramDecls`。
2. epilogue 各批量入口加 paramsList；宿主侧 resolve（config 全局值 × info
   单元值）；四类 stamp 与 meta/claim 口径接入决议结果。
3. clusterCvsWorker 外层指纹追加参数签名（+ 全部成员点 staStyleParams）；
   pointLinkCvsWorker 指纹追加链全局参数签名（`resolveStaChainParams`）。
4. 沙箱测试补齐（§6.3：sandboxStaStyle +5 例、tagStyleSandbox +3 例）；
   lab 声明校验接入（两驱动报告新增 paramErrors，坏声明 = 测试红）。
5. 完成后手动验证：lab 样式带参数 → 改 config 值 → 重录生效。

**批次 C（全局参数 UI）** ✅ 已实施（2026-11-02；type-check 全绿）
1. `StyleParamsForm.vue` + spec 扩展 + 链编辑器接线（Sta/Tag 两个薄壳）。
2. type-check（aarc-core / aarc-web）。

**批次 D（单元级参数 UI）** ✅ 已实施（2026-11-02；type-check 与单测全绿）
1. ControlPointOptions 点级区块；TextTag 编辑面板区块（实际落在
   `sidebars/options/TextTagOptions.vue`——标签文本编辑面板即该组件）。
2. 与编辑 ops/undo/协作的联动验证（预期免费获得，需实测确认）：
   写值方式为直接改 `editing` 对象上的 `staStyleParams`/`tagStyleParams`
   字段，与面板内其他字段（转角半径等）同一通道，由 saveStore 既有的存档
   变更追踪统一落 ops/undo/协作 diff，无需额外接线。

**批次 E（文档与收尾）** ✅ 已实施（2026-11-02）
1. 两份 agent-brief 参数章节；README/主文档补指针；changelog 记录。
   ✅ staStyle/tagStyle 两份 agent-brief 各新增 §8"样式参数"（原 §8 顺延 §9）；
   diy-sta-style/changelog.md 追加 2026-11-02 修订记录；两份主 README 状态块
   补 diy-style-params 指针。
2. Diff.Test 补例；根目录 `node scripts/add-license-headers.mjs --write`。
   ✅ `DiffGeneratorObjectTests.Diff_Object_StyleParamsFields_RecordsChanges`
   （修改/新增/删除三分支，183 例全绿）。
3. 全量测试 + 双端 type-check。

依赖关系：A → B →（C、D 可并行）→ E。B 完成即功能可用（无 UI 时可手动改
存档验证），C/D 是可用性补齐。

## 8. 开放问题

1. ~~string 自由文本参数是否进 v1~~ **已拍板（2026-11-02）：进 v1**
   （`type: 'string'` + 可选 maxLength，缺省上限 1000）。
2. ~~**团级参数聚合**：v1 只给 `info.pts[i].styleParams` 原始值让脚本自行聚合~~
   **已解决（2026-11-03，clusterUnique 机制）**：参数声明新增 `clusterUnique`
   （缺省 true = 团内唯一）——唯一参数的团级决议由宿主自动聚合（成员首个有效值
   ?? 全局 ?? 默认，`resolveClusterStyleParams`），编辑任一成员全团一致、零写入
   放大；显式 `false`（可不同）的参数维持脚本聚合契约（参考实现
   style-beijing 的 `pickClusterText`）。曾评估的"编辑时同步写入全团成员"方案被否：
   团成员关系动态变化，同步只能保一时，且放大存档/undo/协作 op。宿主侧通用聚合
   helper 不再需要——唯一参数宿主已覆盖，可不同参数语义本就该由创作者定义。
3. ~~点级 UI 的展示范围~~ **已拍板（2026-11-02）：取链上声明并集，不做认领
   过滤**（认领状态是渲染期缓存，编辑面板拿不到可靠快照；给未被认领的点设
   参数只是不生效，无害）。
4. **参数值是否进导出产物元数据**（如 SVG 注释）？v1 不做。
5. **链上同 key 参数值的清理**：样式从链移除后全局值留存（§3.2）。若反馈
   "改过的值阴魂不散"，再在链移除时联动清理（注意这会丢用户数据，需确认弹窗）。
6. **枚举 label 的国际化**：样式脚本跨实例流通，label 是脚本内置文本，跟随
   脚本语言，不进宿主 i18n 体系（文档注明即可）。
