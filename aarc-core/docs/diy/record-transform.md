# 录制协议变换指令（transform instructions）实现文档

> 状态：**已实施**（2026-12-08，T1-T5 全部落地）。
> 范围：recordCanvas 机制层（staStyle / tagStyle / customTool 三类沙箱扩展共用）。
> 本文是该项改动的权威实施文档；sandbox.md 约束 3/4、
> diy-sta-style README §4.1 子集清单与三份 authoring brief 已随 T4 回写。

## 1. 背景与目标

### 1.1 缺陷

沙箱样式的绘制走"录制-回放"：脚本面对受限 `RecCanvas` 假 ctx，调用被录为
`RecInstruction` 指令数组，宿主回放到真实画布。该子集**没有任何变换能力**：

- `RecCanvas`（`recordCanvas/types.ts`）无 `save/restore/translate/rotate`；
  `fillText/strokeText` 指令只带 `[text, x, y]`；
- 直接后果：**文本旋转不可实现**。沙箱样式能读到 `TagInfo.tag.angle`
  （collect.ts 已进签名），但没有手段应用它；lab 内置的 `rotated` 样例场景
  （tagStyle/samples.ts）沙箱样式只能画出水平文字；
- 内置 default 样式不受此限：`RecCanvasExecutor.raw` 逃生门暴露完整
  `CvsContext`（`save/restore/rotateAround/scaleAround`），defaultTagStyle 的
  标签旋转（`defaultTagStyle.ts` 的 `save → rotateAround → 绘制 → restore`）
  即依赖它——该逃生门明确"沙箱样式永远拿不到"。

### 1.2 目标

为录制协议引入**通用变换指令**（save / restore / translate / rotate，2026-12-09
追加 scale），使沙箱样式可绘制任意旋转/镜像/平移复合内容，覆盖文本旋转、
左右镜像、旋转图形组合等场景。

### 1.3 历史背景：协议为何一直没有 transform

不是单纯遗漏。`shiftRecInstructions`（types.ts）的注释写明："录制协议无
transform 指令，坐标均为绝对值，故平移只能逐指令改坐标"——tagStyle 陈旧回放
优化（拖动中命中旧录制时按 pos 差量平移复用，`tagStyle/sandboxHost.ts`）依赖
"全部坐标绝对、平移可逐指令独立施加"的性质；任意 rotate 会使逐指令平移在
数学上失效（旋转局部坐标不能被简单加 dx,dy）。

本方案的关键转折：**协议一旦拥有 translate 指令，陈旧平移可以从"逐指令改
坐标"重写为"前缀注入一条 translate"（O(1)），对任意含变换的录制都严格正确**
——原障碍反过来变成性能红利（§5.3）。

## 2. 协议设计

### 2.1 新增指令（RecInstruction）

复用既有 `{ op: 'call' }` 通道，不新增 op 种类：

```ts
| { op: 'call', m: 'save' | 'restore' }            // 并入零参 call 联合类型
| { op: 'call', m: 'translate', args: [number, number] }
| { op: 'call', m: 'rotate', args: [number] }      // 弧度，同 canvas rotate
| { op: 'call', m: 'scale', args: [number, number] } // 2026-12-09 追加
```

### 2.2 RecCanvas 接口新增

```ts
save(): void
restore(): void
/** 平移当前坐标系（逻辑坐标） */
translate(x: number, y: number): void
/** 旋转当前坐标系（弧度，绕当前原点） */
rotate(angle: number): void
/** 缩放当前坐标系（scale(-1, 1) = 左右镜像；2026-12-09 追加） */
scale(x: number, y: number): void
```

组合用法（绕点 (x,y) 旋转 θ，等价于内置样式的 `rotateAround`）：

```js
ctx.save()
ctx.translate(x, y)
ctx.rotate(theta)
ctx.fillText(text, 0, 0)   // 其余绘制同理
ctx.restore()
```

### 2.3 语义约定（协议约束修订）

- **坐标语义修订**：原约束"所有坐标为逻辑坐标（绝对）"修订为"所有坐标为
  **当前变换下**的逻辑坐标"。回放的初始变换 = 录制起点（宿主外层已按视口/
  单元定位），指令流内的 save/restore/translate/rotate 在其上复合。
- **配对平衡（校验器强制）**：对指令流做深度扫描——`save` +1、`restore` −1；
  任意前缀深度 ≥ 0（restore 不得弹出录制起点之外的状态）；**结尾深度必须
  为 0**（完全平衡）。违反即整条录制校验失败，走既有"单元回退 default +
  warn"通道（与 defer 唯一性、渐变 id 先定义后引用等规则同风格）。
- **嵌套深度上限**：`REC_TRANSFORM_DEPTH_LIMIT = 32`（校验选项可覆盖），
  防失控嵌套。
- **单元间不泄漏**：回放器既有外层 save/restore 包裹（sandbox.md 约束 4）
  不变——即使校验被绕过，单个录制的影响也不会溢出本单元。
- **渐变/pattern 语义**：canvas 渐变坐标在**绘制时**按当前 CTM 变换，故
  gradient 定义/引用指令无需特殊处理，自然跟随其绘制点处的变换。

### 2.4 领域侧配套：TagMeta.hitQuad（tagStyle 命中四边形）

变换指令使样式可以任意旋转/变形绘制，而既有 `TagMeta.hitRect`
（`{ dx, dy, w, h }`，宿主按 `pos/angle` 折算）只能表达"轴对齐矩形 +
tag.angle 旋转"，无法覆盖描边外扩、斜切、组合图形等轮廓——`tag.angle`
不能完整反映形状时命中框与绘制错位。配套新增：

```ts
export interface TagMeta {
    hitRect?: { dx: number, dy: number, w: number, h: number }  // 既有，不变
    /** 最终轮廓四边形（四点，相对 pos 的偏移）；宿主仅加 pos，不再按 angle 折算 */
    hitQuad?: [Coord, Coord, Coord, Coord]
}
```

- **优先级**：`hitQuad ?? hitRect ?? default 公式仅测量回退`——原方式零影响；
- **相对 pos 基准**（与 hitRect 同）：保住 active 拖动路径"rect 随 pos 平移
  协变"的性质（绝对坐标会使拖动中命中框滞留原位）；
- **不再施加 angle**：四点即最终轮廓，样式自己负责旋转后的形状；
- **防御性校验**：meta 来自沙箱，登记前检查"恰好 4 点、坐标全为有限数"，
  不合格忽略该字段走下一级回退；
- **消费方零改动**：`textTagRectStore.setTextTagRect` 本就接受 `QuadCoord`
  （`toQuadCoord` 对四边形原样透传），active 装饰黑框复用同一四边形；
- staStyle 无对应物（站名 rect 由 staNameCvsWorker 测量登记），tagStyle 单侧。

## 3. 实现点清单

### 3.1 机制层（recordCanvas/）

| 文件 | 改动 |
|------|------|
| `types.ts` | RecCanvas 接口 +4 方法；RecInstruction 联合类型扩展；`shiftRecInstructions` 重写为前缀注入（§5.3）；模块头注释"坐标均为绝对值"表述修订 |
| `validate.ts` | `callArgCounts` 增 `save:[0,0]` `restore:[0,0]` `translate:[2,2]` `rotate:[1,1]`；主循环加配对/深度扫描（§2.3）；深度上限常量 |
| `adapters.ts` | `RecCanvasRecorder`：4 方法录为对应指令；`RecCanvasExecutor`：直连 CvsContext（`translate`→`translateBy`，`rotate`→新增 `CvsContext.rotate`，`save/restore` 已有）；`replayRecInstructions`：4 个新 case（`ctx.translate` 用 `translateBy`、`rotate` 用新方法）；`playRecInstructions`：4 个新 case 透传；`noopRecCanvas`：补 4 个空方法 |

### 3.2 宿主基础设施

- `common/cvsContext.ts`：新增 `rotate(angle)`（`ctx2d.rotate(angle)`；CvsContext
  的 scale 为单值均匀缩放，与旋转可交换，无剪切风险）。`save/restore/translateBy`
  已有，不动。

### 3.3 沙箱 prelude 假 ctx（3 处，同构小改）

每处 canvas 工厂加 4 个录制方法：

- `tagStyle/sandboxHost.ts` 的 `__mkTagCanvas`
- `staStyle/sandboxHost.ts` 的对应 canvas 工厂
- `customTool/sandboxHost.ts` 的 `__mkRecCanvas`（工具的 overlay 绘制自动获益）

形态统一为：
```js
save: function(){ instructions.push({ op:'call', m:'save' }); },
restore: function(){ instructions.push({ op:'call', m:'restore' }); },
translate: function(x, y){ instructions.push({ op:'call', m:'translate', args:[x, y] }); },
rotate: function(a){ instructions.push({ op:'call', m:'rotate', args:[a] }); },
```

lab（staStyleLab/tagStyleLab/customToolLab）驱动使用真实 prelude 与真实校验器，
自动跟进；node 端 `@napi-rs/canvas` 的 2D 上下文原生支持四个方法，画廊 PNG
路径无需垫片。

### 3.4 不需要动的部分

- `save.ts`/`config.ts`：协议是运行时机制，不进存档 → **无需** saveSchema
  白名单与 `SaveDiffService.cs` 同步；
- 级联/参数机制、meta.hitRect 原路径：不涉及（hitQuad 为新增字段，见 §2.4）；
- default 样式：不走录制，executor 直连行为不变。

## 4. 兼容性论证（不影响已有样式效果）

1. **协议纯增量**：新指令只在脚本主动调用时产生；既有脚本不调用 → 录制
   字节级不变（recorder/prelude 仅在方法被调用时 push）。现存全部样式的
   录制内容、缓存命中、回放结果零变化。
2. **回放路径纯增量**：replay/play 的 switch 新增 case 不影响既有分支；
   旧录制不含新指令，执行轨迹与今天完全一致。
3. **校验器放行而非收紧**：白名单新增 4 个方法名、主循环新增的深度计数
   只对含新指令的录制有意义；既有录制（深度恒 0）通过路径不变。
4. **不进存档、不过网络**：录制是本地即时产物；协作同步的是样式代码与
   save 数据，录制不跨端传输 → 无 diff/迁移/对端一致性问题。
5. **版本交错**：
   - 新宿主 + 旧脚本：无调用，无变化；
   - 旧宿主 + 新脚本（分享/降级场景）：脚本调 `ctx.rotate` 在旧 prelude
     假 ctx 上不存在 → TypeError → 既有 `$unitError` 单元回退 default +
     warn，不崩溃、不污染画布。文档（agent-brief）标注该能力需要的
     最低宿主版本即可。
6. **default/内置样式零改动**：executor 新增方法只是补全接口，default
   样式绘制路径不经过它们。
7. **shift 重写的外部行为等价**：陈旧平移的最终画面逐像素等价（§5.3 论证），
   仅重录进外层缓存的指令列表内容从"平移后的坐标"变为"前缀 translate +
   原坐标"；生产代码对录制只有整体回放一个消费方式（指纹算的是 info 签名
   而非指令内容），无内容级依赖。

## 5. 性能影响论证

### 5.1 常态路径：可忽略且按需付费

- **录制端**：4 种新指令仅在脚本调用时产生，不调用零成本；
- **回放端**：save/restore/translate/rotate 是 canvas 状态栈 O(1) 操作
  （亚微秒级），相对路径/文本光栅化廉价；且回放器外层本就有每单元一对
  save/restore（约束 4），增量是"每处变换多一对"。量级估算：一帧数百
  单元 × 每单元数个变换 ≈ 微秒级，淹没在光栅化成本中；
- **校验端**：主循环每指令常数时间；深度计数是 O(1) 状态；
- **不使用新能力的样式**：全路径零变化（§4.1）。

### 5.2 旋转光栅化的固有成本（与协议无关）

旋转文本/图形比轴对齐绘制贵（字形缓存按角度分桶、抗锯齿采样更重）。但这
是"画出旋转效果"这一需求本身的成本——任何实现方案（包括备选的
"fillText 加 angle 参数"方案）都要支付，且只在实际旋转时发生。协议层
不放大它。

### 5.3 补救路径：shiftRecInstructions 重写为 O(1) 前缀注入（净提升）

**问题**：现状 shift 依赖"坐标绝对"，逐指令拷贝并改写坐标（O(n)）；
含 rotate 的录制无法这样平移（平移与旋转不对易）。

**补救**：协议获得 translate 后，整体平移 (dx,dy) 严格等价于在录制
**开头注入一条 translate 指令**：

```ts
export function shiftRecInstructions(intrs, dx, dy){
    if(!dx && !dy) return [...intrs]
    //defer/none 标记必须保持唯一元素（空列表 = defer），不注入
    if(isRecDeferRecording(intrs) || isRecNoneRecording(intrs)) return [...intrs]
    return [{ op: 'call', m: 'translate', args: [dx, dy] }, ...intrs]
}
```

**正确性**：canvas 语义下录制的全部绘制（路径、文本、图片、渐变——渐变
坐标按绘制时 CTM 变换）都受当前变换影响；前缀 translate 使整段录制在
"平移 (dx,dy) 后的坐标系"中执行，等价于把最终画面整体平移 (dx,dy)。
对含任意 rotate/translate 复合的原录制同样成立：外层平移与内层变换序列
的复合，就是"先平移坐标系、再执行原序列"，无需对易性。

**性能**：O(n) 逐指令拷贝 + 坐标改写 → O(1) 数组拼接。陈旧平移正是拖动
中每帧发生的热路径（tagStyle 拖动防闪烁），此处为**净性能提升**；原
"含变换录制不做平移、回退重录"的降级策略因此完全不需要。

**边界**：
- 空列表/defer/none 不注入（保持标记唯一性语义）；
- 注入产物进 `playRecInstructions` 重录时，translate 被录为普通指令，
  外层缓存内容自洽；
- 注入是宿主侧行为，产物不再过校验器（即便过也合法：translate 无需配对）。

### 5.4 误用面评估（护栏）

- 配对/深度校验（§2.3）拒绝失衡与失控嵌套，坏录制整体拒绝并走单元回退；
- 既有条数上限（`REC_INSTRUCTION_COUNT_LIMIT = 10000`）覆盖新指令；
- transform 不扩大 DoS 面：现有协议本就可以画任意大矩形、上万条指令，
  变换只是改变坐标映射，不引入新的资源消耗维度；
- 批量摊薄红利：一个 `save/rotate/restore` 可包裹任意多笔绘制，"整组
  内容一起旋转"的场景比"每笔自带变换"的方案更省状态操作。

**结论**：方案二的运行时性能影响可控且按需付费；唯一的历史顾虑（陈旧
平移失效）经前缀注入重写反转为净提升。真实代价在实现复杂度（校验器
配对扫描、六个录制/回放面同步），已由 §3 清单收敛。

## 6. 测试计划

单测（aarc-core，vitest）：

1. **round trip**：recorder 录 save/translate/rotate/restore → replay 到
   mock ctx 的调用序列断言（仿 tagStyleRender.test.ts 的 log 断言法）；
2. **校验器**：合法配对通过；`restore` 无前缀 `save` 拒绝；结尾深度非 0
   拒绝；深度超上限拒绝；`translate/rotate` 参数非有限数值拒绝；
3. **shift 前缀注入**：非零平移 → 首元素为 translate 指令且原列表不被
   修改；零平移/空列表/defer/none 原样返回；
4. **陈旧平移集成**（tagStyleSandbox.test.ts 扩展）：含 rotate 的录制在
   pos 变化后陈旧回放，断言回放指令含前缀 translate；
5. **沙箱端到端**：prelude 假 ctx 调用 → epilogue 产出指令 → 宿主校验通过
   → 回放序列正确（sta/tag 各一）；单元内失衡 save 被校验拒绝后回退
   default；
6. **回归**：既有录制缓存/级联/参数测试全量不动作保障；
7. **hitQuad**（§2.4）：登记/优先级（hitQuad > hitRect > 测量回退）/坏值
   回退（非 4 点、非有限数）/active 拖动随 pos 平移协变各一例。

lab 验证：`lab:sta-style` / `lab:tag-style` / `lab:custom-tool` 全场景
headless 校验；可选地在 tagStyleLab 增一个旋转文本示例样式（`rotated`
场景目检 + 画廊 PNG 自证）。

## 7. 风险与开放问题

- **scale（2026-12-09 已追加）**：原 v1 有意排除（非均匀 scale 扭曲
  lineWidth/lineDash、光栅成本更高）；真实需求（标签左右镜像 =
  `translate + scale(-1, 1)`，demo-outline 样式）触发扩展，svgcanvas
  `scale` 齐全故 SVG 导出兼容。非均匀缩放的描边扭曲为脚本自担语义，
  已在 brief 注明。前缀注入平移对含 scale 的录制同样成立（§5.3 论证
  不依赖变换种类）。
- **hitRect 与任意旋转的错位**：tagStyle 的命中矩形由宿主按 `pos/tag.angle`
  折算（recCache.ts），样式若以非 tag.angle 的角度/形状绘制，命中框与实际
  绘制会不一致——**由 §2.4 的 `hitQuad` 解决**（T5 一并落地）；agent-brief
  仍建议主场景旋转角取 `info.tag.angle`（hitRect 路径零成本），非常规轮廓
  用 hitQuad 自传递四点。
- **方案一（fillText angle 参数）作废**：本方案落地后样式可自行
  save/rotate/fillText/restore 实现文本旋转，不再单独实施。

## 8. 推荐实施步骤

- **T1 机制层**：types.ts（接口 + 指令 + shift 重写）→ cvsContext.ts
  （rotate）→ adapters.ts（四面）→ validate.ts（白名单 + 配对/深度）→
  §6 单测 1–3。验收：`pnpm --filter aarc-core type-check` + 单测过。
- **T2 沙箱接线**：三处 prelude 假 ctx（sta/tag/customTool）→ §6 单测
  4–5。验收：全量 vitest 过。
- **T3 lab 验证**：三 lab headless 全场景；tagStyleLab 旋转示例样式 +
  画廊 PNG 目检。
- **T4 文档回写**：sandbox.md 约束 3/4 修订（坐标语义 + 配对规则）、
  diy-sta-style README §4.1 子集清单、diy/README.md 机制总览、三份
  authoring brief（API 速查 + "旋转角取 tag.angle"建议 + 版本要求）、
  symmetry-sta-tag.md、changelog；AGENTS.md 的 diy/ 文档树登记本文档
  （随本设计文档落地先行完成）。
- **T5 hitQuad**（§2.4）：TagMeta 字段 + registerRect 分支与校验 + §6.7
  测试 + diy-tag-style README / tag agent-brief 回写。

每批次独立可提交；T1 单独合入即对既有行为零影响（纯增量 + shift 等价
重写），T2 起新能力对脚本可用。
