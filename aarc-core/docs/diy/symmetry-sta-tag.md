# staStyle 与 tagStyle 的对称性：相同处、不同处与设计取舍

> 本文是 `diy-sta-style/`（车站样式，较成熟）与 `diy-tag-style/`（文字标签样式）
> 两科的**横向对比**文档。机制细节仍以两科 README/sandbox.md 为权威，本文只
> 回答一个问题：两科哪里同构、哪里有意不同、为什么（2026-12-07 建立，
> 覆盖当时的批次状态：staStyle 级联批次 A–C + 参数分层 A2；tagStyle 沙箱
> 批次 C + 级联批次 G + 参数分层 + 闪烁修复）。

## 1. 渲染模型（共同骨架，完全同构）

| 机制 | staStyle | tagStyle | 说明 |
|------|----------|----------|------|
| 绘制录制协议 | `recordCanvas` RecInstruction | 同一领域无关层 | staStyle 下沉而来，tagStyle 复用 |
| 沙箱会话 | iframe + sandbox-runner 常驻会话 | 同构 | 见 diy-sta-style/sandbox.md |
| prelude/epilogue | 宿主批量入口 | 同构 | tagStyle 入口 drawTags/styleMetas |
| 签名命中回放 / 未命中录制 | recFingerprint + 沙箱缓存 | recCache + 沙箱缓存 | 双层签名：宿主签名含 style.recVersion，沙箱内部签名含 info+frame+params |
| 委托语义 | defer/none | defer/none | 'default'/空录制/抛错归一 defer；none 显式隐藏 |
| 变换指令 | save/restore/translate/rotate/scale | 同构（共用 recordCanvas 层） | 2026-12-08（scale 09 追加），配对平衡校验器强制；设计见 record-transform.md |
| 注册表 | default 永驻、`res:{id}` 派生 key、版本号失效 memo | 同构 | 版本号为 shallowRef 响应式源（2026-12-07，两侧同改，见 §4） |
| 参数机制 | StyleParamDecl 五型 + 三层决议 | 同构 | 权威：diy-style-params/ |
| 级联结构 | 点/线/组（含默认分组）→ 全局 | 线/组（含默认分组）→ 全局 | tagStyle 无点级链（v1 范围决策，见 §3.8） |
| 链截断语义 | 显式 'default' = 级联截断符；未注册 id 只截断本级 | 同构（2026-12-08 两侧同改） | "本单元回落内置默认"的表达方式；链编辑器提供"默认样式（不再沿用下级）"选项，预览标注 cutsBelow/cutOff/ignored |
| 支线规则 | 支线链不生效，跟随族主线 | 同口径 | forId 指向支线时按主线参与级联 |
| memo 失效约定 | 换引用修改 + resetterStore 清理 | 同构 | undo/协作通道挂 clearXxxCascadeMemo |
| 导出 | 预热渲染 + whenRecordingsSettled 排空 | 同构 | exporting 进签名，导出帧全部重录 |
| 创作闭环 | staStyleLab + 画廊 + demo 工作台 | tagStyleLab，同构 | 见 diy/README.md §2.5 |

## 2. 结构性差异（由领域形状决定，属合理设计）

1. **渲染单元数量**：staStyle 有三类单元（点/团/链接）与多槽图层协议；
   tagStyle 只有"单条标签"一种单元、单管线。→ tagStyle 无 drawCluster/
   drawLink、无多槽、无 sceneCollect。
2. **归属竞争**：点可属于多条线路，staStyle 需要 `staStylePriority` 同级
   竞争（owner.ts）；标签 `forId` 直达单线，无竞争、无优先级输入。
3. **scope/spread**：staStyle 有单元类别作用域（staStyleChainScopes）与
   传染洪泛（spread）；标签渲染单元只有一种，样式协议本无这两件，tagStyle
   完全没有。
4. **性能层**：staStyle 面对数千点，有帧级全局签名门（frame gate）、
   逐点归属 memo、传染洪泛 memo；tagStyle 面对几十到几百条标签，仅
   WeakMap memo + 引用元组自校验（cascade.ts），无帧门。文档原话：
   "标签数量级小，无帧级短路必要"。
5. **文件组织**：staStyle 按职责拆 cascade（纯函数）/cascadeRuntime
   （memo/帧门）/owner（归属）/cascadeDescribe；tagStyle 合并为
   cascade.ts（归属+级联+memo）+ cascadeDescribe.ts。

## 3. 行为差异（设计取舍，逐项说明）

### 3.1 参数认领过滤（2026-12-07 起两侧同口径）

- **两侧同口径：参数恒参与合并、不做认领过滤**——参数按名作用于链上
  任意接管的样式，未消费即无害；链认领只影响**绘制归属**，不再影响
  **参数可达性**。
- staStyle 原 `levelClaimsCategory` 静态近似（只看链上条目的 scope 勾选）
  已作废删除：跨类别接管（传染）时按"单元自身类别"推断绘制者结构性误伤
  （见 diy-sta-style/leveled-chains.md §9.4 拍板 3 作废说明）；tagStyle
  自批次 G 起即此口径（"取并集不做认领过滤"）。
- **接管标注已落地**（2026-12-08，diy/todo/param-item-display.md）：参数
  表单逐行标注"来源样式 + 是否接管"，接管判定用运行时探针
  （`peekPointClaim`/`peekTagClaim`，经 `recordCanvas/paramRowNotes.ts`
  的 `collectStyleClaimNotes` 链序遍历），不再有"静态近似 vs 运行时"
  双口径；录制到达经 registry 的 `*RecsVersion`（shallowRef）响应式刷新。
  线/组面板无单一单元实例，v1 只标注来源样式名。

### 3.2 active（选中/拖动）路径（有意不对齐）

- staStyle：**选中/拖动中的单元当帧画内置默认样式 + 激活装饰，且永不
  发起补录**（sandboxHost drawPoint 的 `if(info.active) return`）。原因：
  拖动中签名逐帧变化，"补录到达→整帧重绘→签名又变→再请求"会连发渲染；
  数千点规模下不可接受。
- tagStyle：**最近一份非 active 录制 + pos 平移重放**（recCache
  renderActiveWithStyle），选中标签保持自定义外观。
- 取舍：tagStyle 标签少、录制指令短，重放廉价；staStyle 维持防连发
  的旧口径。副作用：staStyle 选中期间看不到自定义外观（已知 UX 缺陷，
  改法同 tagStyle 重放，成本高，暂维持现状）。

### 3.3 未命中当帧渲染：tagStyle 陈旧回放（2026-12-07 闪烁修复，本文档记录的出发点）

现象：标签有沙箱自定义样式时，打开设置菜单（补默认字段）、调整任意
设置项，主画布会闪一帧内置默认样式再恢复。根因是签名失配后沙箱
"当帧委托兜底 + 异步批量补录"的固有流程，staStyle 同样存在（站点小
不易察觉）。

修复（仅 tagStyle，staStyle 维持现状）：

- `SandboxedTagStyle.drawTag` 未命中时不再无条件画委托目标：
  - 上一份录制为**内容** → 按 pos 差值平移后回放（`shiftRecInstructions`，
    recordCanvas/types.ts——录制协议无 transform 指令，坐标全是绝对值，
    故平移为逐指令坐标拷贝），签名失配后延续旧外观一两帧，新录制到达
    经 recVersion++ 重录切换；
  - 上一份为 **none**（显式隐藏）→ 保持隐藏；
  - 无旧录制 / 旧为 defer / **导出帧** → 维持当帧委托兜底（导出必须拿
    真实内容，陈旧内容不可外流）。
- 性能：热路径（命中回放）零改动；未命中路径以"回放旧录制"替代"画
  默认样式"，同数量级；异步流量与重录轮次不变；缓存条目仅 +2 个
  number。标签量级下恶化可忽略。
- 测试：`tagStyleSandbox.test.ts`"未命中陈旧回放"组 4 例（文字变化、
  pos 平移、none 保持隐藏、导出帧兜底）。

### 3.4 点级/标签级链（范围决策）

staStyle 有点级链概念（ControlPoint.staStyle）；tagStyle 侧的标签级链
`TextTag.tagStyleChain` 已于 2026-12-07 落地（四级：标签 > 线 > 组 > 全局，
无归属解析、不受支线跟随主线规则影响，预览目标 `{ kind: 'tag' }`）。
设计记录见 diy-tag-style/README.md §7.1。

### 3.5 UI 丰富度

StaStyleChainEditor 带 scope/spread 开关与优先级输入，预览展示候选
竞争/传染/认领范围；TagStyleChainEditor/TagStyleCascadePreview 为简化
版（协议无这些概念）。参数编辑两侧共用泛化 `field` prop 后的
StaStyleUnitParamsEditor。全局资源管理两侧同为 StyleScriptResourceConfig
的薄壳（StaStylesConfig/TagStylesConfig）。

## 4. 同步修复记录（2026-12-07 对称性排查批次）

排查中发现并修复的**双侧同病灶/不对称缺陷**：

1. **注册表版本号非响应式**（双侧同病灶）：`staStyleRegistryVersion`/
   `tagStyleRegistryVersion` 原是普通模块计数器，面板 computed（参数
   声明并集/级联预览）经 `getStaStyle*`/`getTagStyle*` 间接读它建立
   memo 失效输入，但沙箱样式异步加载完成时它不是响应式源，面板永远
   停留在"加载中"的决议（渲染逐帧命令式取用不受影响，表现为"画布已是
   新样式、面板仍显示旧样式"）。修复：改 shallowRef。
2. **`*LeveledParamDecls`/`describeXxxCascade` 缺版本依赖**（双侧）：
   这两个函数直接 `getXxxStyle()`（非响应式 Map 读）且不读注册表版本，
   仅有 registry 响应式化不足以覆盖面板路径；已在函数头部补读版本号
   建立依赖。
3. **ControlPointOptions 参数并集误用全局链**（staStyle 侧遗留）：
   点设置面板 `staParamRows` 曾用 `getActiveStaStyle()`（纯全局链），
   与渲染的 `getStaStyleForPoint` 逐点级联不同源——线/组级链用了全局链
   没有的样式时，点面板漏掉该样式的参数行。已改为 `getStaStyleForPoint`
   （tagStyle 侧 TextTagOptions 自批次 G 起就是逐标签的，此次对齐）。
4. **注销语义对齐**：tagStyle 注销原为无条件 bump 版本，改为 staStyle
   同口径（仅确有删除时 bump）。
5. **回归测试**：`tagStyleRegistryVersion.test.ts`（注册/注销响应式）。

## 5. 已知不对齐/待修

- **tagStyle 分层参数未进沙箱录制输入**：`SandboxedTagStyle.effectiveParams`
  以 `info.tag.tagStyleParams`（标签原始值）为单元值输入，线/组级
  tagStyleParams 只进了外层签名、未进沙箱（staStyle 侧 stripPointInfo
  携带的是 mergeLeveledStaStyleParams 合并值，无此问题）。后果：线/组级
  参数对沙箱样式不生效且不报错。修复口径：collectTagInfo 携带合并值，
  对齐 staStyle 的 info.styleParams 通道。
