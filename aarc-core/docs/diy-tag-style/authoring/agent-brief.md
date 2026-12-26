# 文字标签样式创作 Agent 简报

> 给 coding agent 的任务说明书：为 AARC 创作"自定义文字标签渲染样式"脚本。
> 读完本文即可开工。行为细节的单一事实来源是源码（文中标注路径），
> 本文不复读实现，只给任务必需的契约与速查。
> （机制与车站样式同构，对标 `aarc-core/docs/diy-sta-style/authoring/agent-brief.md`。）
> 三类脚本共用的交付物格式/验证闭环/输出纪律见
> [../../diy/authoring-common.md](../../diy/authoring-common.md)（本文只写标签样式特有部分）。

## 1. 任务

开工前：先 `git pull` 一次，确保当前是最新提交。

产出一个 `.json` 条目文件：`code` 字段是一段在**同步顶层**调用
`register('tagStyle', {...})` 的脚本，决定编辑器里文字标签（textTag）怎么画。
条目形状与 `TagStyleResource` 同构——创作完成即可整体复制走（上传为资源/分享）。

交付物（仓库根 `tagStyleLab/` 工作区）：

1. `tagStyleLab/styles/<kebab-name>.json` —— 单样式完整条目：

```json
{
  "name": "验证-xxx",
  "description": "……（验收清单，见下）",
  "code": "register('tagStyle', { … })"
}
```

   - `name`：样式名（中文，带场景前缀，如 `验证-xxx` / `风格-xxx`；
     缺省时以文件名兜底）
   - `description`：**写给人类检查者的验收清单**——预期看到什么、怎么操作验证、
     哪些地方是刻意的。参照既有 `验证-*` 条目的写法
   - 可选元数据（有则填，无则省略整个字段）：`summary`（简短描述）、
     `copyrightOwner`（版权所有者）、`license`（许可证表达式，如 SPDX
     `"CC-BY-SA-4.0"`）、`caveats`（注意事项：什么场景效果不佳、应避免）
   - `code`：样式脚本本体（JSON 字符串，注意换行转义）
2. 跑通第 6 节的验证循环

最小模板：

```js
register('tagStyle', {
    id: 'my-tag-style',
    displayName: '我的标签样式',
    drawTag(info, ctx, frame) {
        const t = info.tag
        const text = t.text ?? info.forLine?.name ?? ''
        if (!text) return 'default'
        ctx.font = {
            fontSize: frame.palette.textTagFontSizeBase,
            font: frame.palette.textTagFont, weight: frame.palette.textTagFontWeight,
            style: frame.palette.textTagFontStyle
        }
        ctx.fillStyle = t.textOp?.color ?? frame.palette.textTagFontColorHex
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, t.pos[0], t.pos[1])
    },
    // 可选：命中矩形（相对 tag.pos 的轴对齐矩形，宿主折算旋转后登记框选/命中测试）
    meta(info) {
        return { hitRect: { dx: -60, dy: -20, w: 120, h: 40 } }
    }
})
```

## 2. 运行环境与硬约束

脚本在沙箱中运行（生产为 iframe + sandbox-runner，lab 为 eval 模拟，同一
prelude/epilogue）：

- **无 DOM、无网络、无异步、无定时器**；`register` 必须同步顶层调用
- 只能用 `ctx` 上的 **TagCanvas 白名单**（见第 4 节），无 measureText
- 所有数值必须有限（NaN/Infinity 会被校验拒绝）；单标签指令条数有上限（10000）
- **录制模型**：脚本的 drawTag 不是每帧都跑——宿主按"信息签名"缓存录制结果并
  回放。脚本必须是 info + frame 的**纯函数**：同样的输入画同样的东西；
  不要试图做动画/随机/累积状态（签名没变的帧根本不会执行脚本）
- **颜色引用逐帧解析**（见第 5 节 TagColorRef）：线路淡化/强调等随时间变化的
  颜色用 ColorRef 表达，回放器每帧解析，不需要重录
- **active 标签不重录**：编辑器里被选中/拖动的标签不调用脚本（高频路径不
  重录）——外观取该标签最近一份录制按 pos 平移重放，黑框 + 锚点十字由宿主
  补画（黑框套 meta.hitRect 四边形），rect 按 meta.hitRect 口径随 pos 登记；
  无录制/委托时回退 default + 装饰（lab 里仍会直接调用脚本，属预期差异）
- 某标签脚本抛错：该标签回退 default（非致命）；脚本顶层抛错/未注册：整个样式
  不可用（errored，永久回退 default）
- 与车站样式的差异：单管线（点/团/链接三管线 → 标签单管线），无多槽协议、
  无 clusterZOrder

## 3. 委托与不画（defer / none）

这是最容易踩错的语义：

| 想要的效果 | 做法 |
|---|---|
| 本标签**交给链中下一个样式/默认样式** | 一笔不画；或 `return 'default'`；或 `ctx.deferToDefault()`（画了又反悔时） |
| 本标签**显式画空（隐藏）** | `return 'none'`；或 `ctx.drawNothing()` |

**空录制 = 委托，不是隐藏**。想隐藏必须显式 none。
显式 none 会**截断样式链**（排在本样式之后的样式不再被问）；defer 则沿链下传，
链尾由内置 default 兜底。

**兜底长什么样（default 速览）**：defer 出去的标签由内置 default 渲染
（`aarc-core/src/models/cvs/tagStyle/defaultTagStyle.ts`）——普通线路标签 =
文字包围盒填充线路色 + 反色二值文字（淡化时变白）+ padding 描边；地形线路标签 =
文字 + 线路色衬线；纯文本标签 = textOp/palette 色文字 + 可选白边（carpet）+
icon。想做"改默认某一部分"的样式时先读它，再决定哪些场景直接 defer。

## 4. TagCanvas 白名单

方法：`beginPath` `closePath` `moveTo` `lineTo` `arc`
`quadraticCurveTo` `bezierCurveTo` `arcTo` `ellipse` `roundRect`
`fill` `stroke` `strokeRect` `fillRect` `setLineDash` `fillText` `strokeText`
`createLinearGradient` `createRadialGradient` `createPattern` `drawImage`
`save` `restore` `translate` `rotate` `scale`（变换，2026-12-08/09）
（沙箱录制实现另有 `deferToDefault()` / `drawNothing()`）。
曲线坐标均为逻辑坐标；`roundRect` 的 radii 为数值或 4 元组（四角），
`ellipse`/`arc` 末位 counterClockwise 可省略。渐变返回句柄，仅支持
`addColorStop(offset, color)`（color 可为字符串或 TagPaint），句柄可赋给
`fillStyle`/`strokeStyle`；`drawImage(dataUrl, x, y, w, h)` 与
`createPattern(dataUrl, repetition)` 的第一个参数必须是
`data:image/*;base64,...` 字符串（repetition 为 `repeat`/`repeat-x`/
`repeat-y`/`no-repeat`；图片解码语义同车站样式：宿主按 URL 缓存解码，
首帧可能未就绪被跳过，解码完成后自动重绘补回）。

变换（2026-12-08/09）：`save`/`restore` 必须**配对平衡**（校验器强制：restore
不得多于 save、录制结尾全部闭合、嵌套 ≤ 32），失衡整条录制被拒绝并回退
默认样式。绕点 (x,y) 旋转 θ 的写法：
`ctx.save(); ctx.translate(x, y); ctx.rotate(θ); /*绘制*/ ctx.restore()`。
左右镜像：translate 后 `ctx.scale(-1, 1)`。注意**非均匀 scale 会扭曲
lineWidth/lineDash**（描边随变换缩放），镜像（|scale|=1）不受影响。
**旋转标签时角度请取 `info.tag.angle`**（如 `ctx.rotate(t.angle ?? 0)` 绕
`t.pos`）——宿主按 pos/angle 折算命中矩形，用同一角度命中测试自动正确；
自定义角度/非常规轮廓的命中对齐见 meta.hitQuad（diy-tag-style README）。

属性：`fillStyle` `strokeStyle`（TagPaint，见第 5 节）、`lineWidth`、
`globalAlpha`、`lineJoin`、`lineCap`、`font`（TagFont 对象，**不是** CSS font
字符串）、`textAlign`、`textBaseline`。

- 坐标全部是**逻辑坐标**（与 tag.pos 同坐标系），不需要管缩放/平移
- `font` 形如 `{ fontSize: 30, font: '字体栈', weight: 'bold', style: 'normal' }`；
  fontSize 为逻辑单位；无 measureText，用 textAlign/textBaseline 锚定。
  **缺省 `font` 会回落 `sans-serif`**，与编辑器默认标签字体
  （palette `textTagFont`/`textTagSubFont`）不一致——正文务必带上 palette
  字体栈（参考 `tagStyleLab/styles/style-capsule.json` 的 `cssStack`，
  palette 的换行分隔字体栈需转 CSS 逗号分隔栈）
- 需要实测文本尺寸时：**自建 `new OffscreenCanvas(8,8).getContext('2d')` 用其
  measureText**（TagCanvas 子集无 measureText，但沙箱 worker 内 OffscreenCanvas
  可用；建议放大 100 倍测量再除回得逻辑单位，参考
  `tagStyleLab/styles/style-capsule.json`）。lab 的 node 端已垫
  @napi-rs/canvas 实现并注册 CJK 字体，脚本可直接使用
- 每个标签的绘制被隔离（save/restore），可以放心改属性
- **旋转/锚定自己处理**：default 样式按 tag.angle/anchorX/anchorY 做变换，
  自定义样式拿到的是未旋转的原始坐标系，需要旋转效果时自行用
  `moveTo` 前变换或按 angle 计算（ctx 白名单无 rotate/translate——
  用三角函数展开坐标，或以 pos 为原点逐点计算）

## 5. 颜色：字符串 vs ColorRef

`fillStyle`/`strokeStyle` 接受：

```ts
type TagPaint = string                          // 固定色，如 '#e02020'
  | { $colorRef: 'line', lineId: number }       // 线路标签实际色（含淡化），逐帧解析
  | { $colorRef: 'lineText', lineId: number }   // 线路标签文字色（淡化→白，否则 tagTextColor ?? 反色二值）
  | { $colorRef: 'palette', key: TagPaletteColorKey }
// TagPaletteColorKey = 'bgColor' | 'textTagFontColorHex' | 'textTagSubFontColorHex'
```

- **`{ $colorRef: 'line', lineId }`**：线路色的引用。回放时逐帧解析——线路被
  时间切片/强调淡化时颜色自动跟随变灰。**要随淡化联动就用 ref**（lineId 必须
  与 info.forLine.lineId 一致）
- **`info.forLine.color`**：签名时刻的当前实际色快照（字符串，含淡化）。要固定
  色用它（注意：颜色变化会触发重录）
- **palette ref**：帧级 palette 取色（跟随用户配置）
- **⚠️ lineText 的白字前提**：default 给线路标签画**线路色底块**，
  lineText 决议出的白字靠底块衬底。无底色块的样式（竖杠、描边、纯文字类）
  **不要用它画正文**——白字落在亮色画布/地图上直接不可见；正文改用 palette
  深色（`textTagFontColorHex`）或 `info.forLine.tagTextColor`，只让强调色
  （竖杠、衬线等）用 line ref。参照 `tagStyleLab/styles/style-line-bar.json`
- 与车站样式的差异：标签最多关联一条线路（forId），无 clusterRule/atPt/side

## 6. 验证循环（每次改脚本必跑）

```bash
pnpm --filter aarc-core lab:tag-style       # headless：全场景录制 + 真实校验器
pnpm --filter aarc-core lab:tag-style:png   # 同上，另出画廊 PNG 到 tagStyleLab/gallery/
```

- lab 用共享样例库（`aarc-core/src/models/cvs/tagStyle/samples.ts`）驱动你的脚本：
  15 个场景（base/main-sub/op-override/anchored/rotated/translucent/carpet-off/
  width-wrap/forline-common/forline-text/forline-terrain/forline-downplayed/
  forline-textcolor/icon-pending/active）× normal/exporting 两帧 + meta 批量校验
- 任一场景执行抛错或录制/meta 校验失败 → 测试红，报错带场景名 → 修到全绿
- **视觉自证**：跑 `:png` 后读 `tagStyleLab/gallery/<name>.png`——网格图里每格
  一个场景（defer 的格子显示的是 default 兜底内容，即编辑器实际所见）
- **实战存档自证**（可选）：把小型真实存档放到 `tagStyleLab/preview.save.json`
  （已 gitignore；**勿过大**——每个样式都要整幅渲染一遍，用于关注局部效果），
  `:png` 会额外产出 `gallery/<name>@real.png`：真实存档整帧回放
  （defer/错误单元以 default 兜底；单元错误处有红色 ERR 标记）
- 人类侧最终目检（编辑器真实环境）由创作者负责，不在你的循环里；
  画廊页 `pnpm --filter aarc-web dev` 后访问 `http://127.0.0.1:5173/#/TagStyleLab`。
  更快的真实环境目检：把条目文件留在 tagStyleLab/styles/，`pnpm --filter
  aarc-web dev` 进 demo 体验环境即见（同步脚本自动注入 demo 存档的
  dataSource，demo 环境参数改动不保留，见 AGENTS.md"DIY 资源 demo 工作台"）
- 画廊样例的 paint 解析已按**场景 forLine 快照**解析（含淡化灰），本样式
  直画的格子可目证 `$colorRef` 淡化联动；仅 defer 兜底（default 渲染）的
  格子仍显示非淡化色——兜底用的合成存档未做淡化态（`samples.ts` 的已知差异）

## 7. 输入数据速查

完整定义与注释见 `aarc-core/src/models/cvs/tagStyle/types.ts`（字段语义以它为准）。

**TagInfo**（drawTag / meta 的输入）：
`tag`（存档 TextTag 本体：`id/pos/forId/text/textS/textOp/textSOp/padding/
textAlign/width/anchorX/anchorY/dropCap/dropCapLength/icon/opacity/angle/
carpet/carpetWidth/carpetOpacity/sunken/zIndex`——送进沙箱的是逐字段拷贝的
纯数据）、`active`（激活装饰开关；编辑器内 active 标签实际不进沙箱——宿主
平移重放最近录制并补画装饰）、`forLine?`、`icon?`

**TagForLineContext**（tag.forId 解析结果，无 forId 或线路缺失时缺省）：
`lineId`、`lineType`（0 普通 / 1 地形——枚举 LineType）、`color`（当前实际色
快照，含淡化）、`downplayed`（淡化态）、`tagTextColor?`（线路指定的标签文字色）、
`name?/nameSub?`（线路名/副名——tag 文本缺省时的回退文本）
- 注意：`forId` 指向的线路被删除时宿主回退为纯文本标签语义（forLine 缺省），
  样式要对 `forLine` 缺省健壮

**TagIconContext**（tag.icon 指向的图标条目存在时）：`iconId`、`width`（钳制后
有效宽度，缺省 50 下限 10）、`ready`（图片解码就绪；未就绪时按无 icon 渲染）、
`naturalWidth?/naturalHeight?`

**frame: TagRenderFrameContext**：`exporting`（导出模式）、`palette`（TagPalette：
`bgColor/lineWidth` + 主文本 `textTagFont/textTagFontStyle/textTagFontWeight/
textTagFontSizeBase/textTagFontColorHex/textTagRowHeightBase` + 副文本
`textTagSubFont*/textTagSubFontSizeBase/textTagSubFontColorHex/
textTagSubRowHeightBase` + 分类全局配置 `textTagPlain/textTagForLine/
textTagForTerrain`（TextTagPerTypeGlobalConfig，default 样式三态合并输入）+
白边 `textTagCarpet/textTagCarpetWidth/textTagCarpetOpacity` + 首字放大
`textTagForLineDropCap/textTagForLineDropCapDetect`）。palette 逐帧构建并进签名
（palette 变化 = 重录）

**meta(info) => TagMeta**（可选）：`hitRect?: { dx, dy, w, h }`——命中矩形，
相对 tag.pos 的偏移与宽高（未旋转的轴对齐矩形），宿主按 pos/angle 折算后登记
textTagRectStore（命中测试/框选依赖）。缺省 = 宿主按 default 公式重测（不绘制）。
另有 `hitQuad?: [[x,y],[x,y],[x,y],[x,y]]`（2026-12-08）——最终轮廓四点（同样
相对 tag.pos），宿主仅加 pos、**不再按 angle 折算**，与 hitRect 同给时优先；
用于配合变换指令绘制的任意旋转/非常规轮廓（tag.angle 不能完整反映形状时），
结构非法（非恰好 4 点/坐标非有限）时忽略该字段。
meta 必须是对象、字段值有限数值；每标签随录制同批取一次，不是逐帧。
注意 meta 签名只有 `info`，**拿不到 frame/palette**——要实测文本尺寸只能
硬编码基础字号（如主 30 / 副 16，见 style-capsule.json）；palette 默认值
变动时 meta 测量会漂移，验收时留意。
**样式画的形状与 default 差异较大时应提供 hitRect（非常规轮廓用 hitQuad）**，
否则框选/点选手感错位。

## 8. 样式参数（style params）

> 机制与车站样式完全同构，总设计见 `aarc-core/docs/diy-style-params/README.md`；
> 本节只列标签侧差异，完整契约（声明 schema/五种类型的字段/校验规则）见
> `docs/diy-sta-style/authoring/agent-brief.md` §8 与
> `src/models/cvs/recordCanvas/params.ts`。

声明：register 对象上加 `params` 数组（与 `id`/`displayName` 同级静态字段）：

```js
register('tagStyle', {
    id: 'my-tag-style',
    displayName: '我的标签样式',
    params: [
        { name: 'borderWidth', label: '描边宽度', type: 'number',
          default: 2, min: 0, max: 10, step: 0.5 },
        { name: 'badgeText', type: 'string', default: '', maxLength: 8,
          scope: 'unit', description: '逐标签设置角标文字' }
    ],
    drawTag(info, ctx, frame, params) {
        ctx.lineWidth = params?.borderWidth ?? 2
        // …
    },
    meta(info, params) { /* … */ }
})
```

决议与传递：`drawTag(info, ctx, frame, params)`、`meta(info, params)`——params 为
末位参数，只含声明过的键且恒有值，三层决议：**单元级覆盖 ?? 全局值 ?? 声明默认
值**。`scope: 'global'|'unit'|'both'`（缺省 both）控制参数出现在全局 UI（样式链
编辑器 → 链条目 → 参数）还是单元级 UI（标签编辑面板"标签样式参数"区块）。

与车站样式的差异：

- 单管线，无团/链接——`drawTag` 的 params 即完整三层决议值（含单元级覆盖），
  不需要像 drawCluster 那样自行聚合成员覆盖
- 单元级原始覆盖在 **`info.tag.tagStyleParams`**（tag 是存档 TextTag 本体；
  对标车站样式的 `info.styleParams`）

纪律与坑（与车站样式相同，择要重申）：

1. 参数进录制签名——用户改值自动重录，params 当纯输入用
2. **兼容旧宿主**：旧版本不传末位参数，`params` 可能为 `undefined`——一律
   `params?.x ?? 默认值`（默认值与声明 `default` 一致）
3. 参数值只有 number/boolean/string 三种标量
4. color 参数决议层不做格式校验——声明 `default` 务必用合法色值
5. meta 也接收 params，其缓存口径含参数——按参数算 hitRect 是安全的
6. 非法声明项逐项降级丢弃；lab 报告含 `paramErrors`，写完跑
   `pnpm --filter aarc-core lab:tag-style` 确认声明干净

## 9. 输出纪律与常见坑

输出纪律：
- **禁止修改项目本身的行为**：创作标签样式只交付 `tagStyleLab/` 内的脚本条目，
  不要改动编辑器/渲染管线/宿主源码来迁就样式——样式脚本是要随存档迁移到其他
  实例运行的，依赖本地改动的样式在别人那里会不可用。如果用户明确要求修改项目
  行为，先告知后果（样式将依赖该改动、迁移后失效），确认后再做
- 条目的 description 就是验收清单，写"预期表现 + 验证点"，不要写空话
- 必须处理退化输入：`forLine` 缺省（孤儿 forId/纯文本标签）、`text` 为空
  （回退线路名）、`icon` 未 ready、active 帧（lab 会喂这些场景，别让你的脚本
  在它们上面抛错）
- 脚本要同时适配导出帧（lab 跑 normal/exporting 两帧；需要区分时用
  `frame.exporting` 分支，如导出时换高对比配色）

常见坑：
1. **什么都不画 ≠ 隐藏**——那是委托（见第 3 节表格）
2. 不要做动画/随机/跨标签状态——录制按签名缓存，不是每帧执行
3. 颜色要随淡化联动必须用 `{ $colorRef: 'line', lineId }` 引用，不能烤成
   `forLine.color` 字符串（后者进签名，颜色变化才重录）
4. `ctx.font` 是 TagFont 对象；赋 CSS font 字符串会被校验拒绝
5. 白名单无 rotate/translate/measureText——旋转用三角函数展开坐标，测字用
   自建 OffscreenCanvas（见第 4 节）
6. `id` 必须是字符串且全局唯一（注册表拒绝与 default 相同的 id）
7. **active 标签编辑器内不调用脚本**（宿主平移重放最近录制 + 补画激活装饰，
   rect 按 meta.hitRect 登记）——不要依赖脚本处理 active 态；lab 里 active
   场景仍直接调用脚本，属预期差异
8. 样式形状与 default 差异大时记得给 `meta().hitRect`，否则框选/点选错位
9. `forId` 线路被删后标签回退纯文本语义（forLine 缺省）——线路名回退
   `tag.text ?? forLine?.name` 才对
10. 白边（carpet）/置底（sunken）/层级（zIndex）是**宿主渲染次序**语义：
    sunken 标签垫在线路之下、zIndex 决定同组盖叠——样式脚本只管画内容，
    不要试图在脚本里模拟盖叠次序
11. lineText 是"白字靠线路色底块衬底"的决议（见 §5）——无底衬样式用它画
    正文会在亮色背景上不可见；参照 style-line-bar.json 的深色正文方案
12. **`textBaseline: 'middle'` 不是视觉居中**——它按字体度量框（em /
    ascent-descent）对齐，CJK 字形墨迹在度量框内偏上（微软雅黑 37px 实测
    偏上约 0.1 倍字号，下方空隙明显更大）。给文本套对称外框（胶囊/徽章/
    底块）时偏移会显形。要严格居中：自建测量画布取
    `measureText(text).actualBoundingBoxAscent/Descent`，改
    `textBaseline: 'alphabetic'`，纵坐标 `+ (asc - desc) / 2` 按墨迹中心
    定位（参考 style-capsule.json 的 `inkShift`）。度量与绘制必须用同一
    字体栈；度量对象缺 actualBoundingBox* 字段时按 CJK 常见度量
    （上 0.85 / 下 0.15 em）兜底，实测以目标字体为准
13. 副文本/多行文本同理：`'top'`/`'bottom'` 锚的也是度量框边而非墨迹边，
    声明的"间距"会叠上字体内部行距；对间距敏感时同样按 actualBoundingBox
    换算到墨迹边（style-capsule.json 的副文本按墨迹顶对齐 subGapFactor）

参考样例：`tagStyleLab/styles/`（style-capsule.json 演示胶囊+OffscreenCanvas
测量+meta.hitRect；verify-*.json 各针对一个特性，description 即说明）。
