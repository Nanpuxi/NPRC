# DIY 脚本创作公共契约（三类脚本共用）

> 适用于车站样式（staStyle）、文字标签样式（tagStyle）、自定义工具
> （customTool）三类沙箱脚本的创作者。各类型特有的 API 与语义以各自的
> `diy-*/authoring/agent-brief.md` 为准；本文只收三份契约中**逐字重复或
> 同义重复**的部分，避免三处漂移。
> 公共机制背景见同目录 [README.md](README.md)。

## 1. 交付物格式

三个 lab 工作区（仓库根 `staStyleLab/styles/`、`tagStyleLab/styles/`、
`customToolLab/tools/`）条目文件同构——每文件一个完整 JSON 条目：

```json
{
  "name": "风格-xxx / demo-xxx / 工具名",
  "description": "写给检查者的验收清单：预期看到什么、怎么操作验证、哪些是刻意的",
  "code": "register('<type>', { … })",
  "summary": "可选，简短描述",
  "copyrightOwner": "可选", "license": "可选（SPDX 表达式）", "caveats": "可选"
}
```

- `name`：中文、带场景前缀（`风格-`/`验证-`/`demo-`）；缺省以文件名兜底；
  **name 是 dataSource 合并的去重键**，全局不得重名（同步脚本对重名报错）。
- `code`：在**同步顶层**调用 `register` 的脚本本体（JSON 字符串，注意换行转义）。
- 宽容解析口径统一（与宿主解包同构）：对象取 `code` / 数组取 `[0].code` /
  非 JSON 视为脚本原文（仅工具 lab 接受裸脚本）。

## 2. 运行环境硬约束（三类相同）

- iframe + sandbox-runner 沙箱：**无 DOM、无网络、无异步定时器**；
  `register` 必须同步顶层调用。
- 所有数值必须有限（NaN/Infinity 被校验拒绝）；单帧录制指令上限 10000 条；
  图片 dataURL ≤256KB、文本 ≤64KB。
- **录制 = 纯函数纪律**：绘制不是每帧执行——宿主按签名缓存并回放，签名
  不变的帧根本不跑脚本。**动画/随机/跨帧累积状态无效**。
- `ctx.font` 是 `{fontSize, …}` 对象（palette 字体栈转 CSS 逗号分隔），
  赋 CSS font 字符串被校验拒绝。
- 沙箱内可自建 `new OffscreenCanvas(8,8)` 用其 `measureText` 实测文本
  （TagCanvas/RecCanvas 子集无 measureText；生产沙箱 worker 有
  OffscreenCanvas 全局；lab node 端已垫 @napi-rs/canvas + CJK 字体）。
- 挂起姿势（**类型间差异，注意**）：customTool 脚本末尾以
  `await new Promise(() => {})` 挂起等待宿主 invoke 是**正常收尾**；
  staStyle/tagStyle 脚本注册完成后**不应**挂起（一次性注册，无invoke 驱动）。

## 3. 验证闭环（每次改脚本必跑）

```bash
pnpm --filter aarc-core lab:sta-style[:png]      # 或 lab:tag-style / lab:custom-tool
```

- lab 用共享样例库驱动脚本：真实 prelude/epilogue + 真实校验器，任一场景
  抛错/校验失败 → 测试红（报错带场景名）→ 修到全绿。
- `:png` 出画廊网格图到 `<lab>/gallery/`（已 gitignore），读图自证；
  关注实战效果可放 `<lab>/preview.save.json`（已 gitignore，勿过大）。
- 最终人类目检走 **demo 工作台**：条目留在 lab 目录即可，
  `pnpm --filter aarc-web dev` 进 demo 体验环境（同步脚本自动注入
  dataSource；demo 禁保存，参数改动仅内存态不保留）。
- 更多工具/能力维度（如自定义工具第四/五项行为）的 headless 验证口径
  见 diy-custom-tool README 与 customToolLab 驱动注释。

## 4. 输出纪律（三类相同）

- **禁止修改项目本身的行为**：只交付 lab 内的脚本条目，不改编辑器/宿主
  源码来迁就脚本——脚本要随存档迁移到其他实例运行，依赖本地改动的脚本
  在别人那里不可用。
- `description` 就是验收清单：写"预期表现 + 验证点"，不写空话。
- **必须处理退化输入**：未声明的切片 undefined、空数组、被引用 id 已不存在
  （用户并发删改）、孤儿 forId、icon 未就绪——宁可 no-op/委托不要抛错
  （抛错=该帧不画/该标签回退 default/该 action 报错，均应主动避免）。
- 脚本要适配导出帧（lab 跑 normal/exporting 两帧；需要区分时用
  `frame.exporting` 分支）。

## 5. 公共常见坑（三类共通部分的精选）

1. 空录制的语义**因类型而异**：staStyle/tagStyle 空录制 = 委托链下一个
   （要隐藏须显式 none）；customTool 空录制 = 不画（无委托概念）。
   各看各自 agent-brief 的委托表。
2. 颜色随淡化联动必须用 ColorRef 引用（`{ $colorRef: 'line', … }`），
   不能烤成字符串快照（后者进签名，颜色变化才重录）。customTool v1 无
   ColorRef（纯字符串色）。
3. 白名单无 rotate/translate——旋转用三角函数展开坐标。
4. 测量与绘制必须用同一字体栈；`'middle'`/`'top'` 锚的是度量框不是墨迹框，
   严格居中按 actualBoundingBox 换算（参考 style-capsule.json 的 inkShift）。
5. id 必须是字符串且全局唯一；注册 key 由宿主从资源条目派生
   （`res:{条目id}`）——脚本自报 id 只做展示/兜底，不用于寻址。
6. 素材文件（图片/pattern）首帧可能未就绪被跳过，解码完成后宿主自动
   重绘补回——不要为实现"等图"而自起轮询。
