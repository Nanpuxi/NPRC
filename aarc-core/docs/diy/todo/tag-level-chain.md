# 待办：标签级样式设置（TextTag.tagStyleChain）

> 推荐实施顺序：三待办中**第一个做**（级联结构定型是另两个的前置）。
> 状态：**已完成（2026-12-07）**——按本文实施要点全项落地，另补
> `getSandboxedTagStylesInChain` 导出并集含标签级链（实施要点未列，
> 属同一变更的必备配套）；测试 18 → 25 例全绿。
> 关联：批次 G 级联（diy-tag-style/README.md §7）、
> 对称性文档（../symmetry-sta-tag.md §3.4）。

## 目标

让单条标签可以设置自己的标签样式链（`TextTag.tagStyleChain`），优先级
高于线路/线路组/全局链——补上标签设置面板里"选择标签样式的下拉框"
的缺位（v1 时有意留待真实需求，见 cascade.ts 头注释"TextTag 级链
留待真实需求"）。

## 前提步骤

- 无硬前提：批次 G 级联已落地（级联拼接/memo/参数分层/链编辑器
  组件都是现成设施）。开工前跑一次 `tagStyleLeveledChain.test.ts`
  确认基线绿即可。
- 软前提（可并行，但建议先定）：无。本项与另两个待办互不依赖，
  但它们的展示都建立在级联结构之上，故本项先行。

## 实施要点

1. **数据模型**：`save.ts` 的 `TextTag` 加 `tagStyleChain?: string[]`
   （键控数组元素内部的新数组，走 AARC.Diff keyed obj replace，
   **无需** SaveDiffService 注册——对照批次 G 的
   `Line.tagStyleChain` 先例）。
2. **白名单**：同步 `save/saveSchema.ts` 的 TextTag props 节点
   （漏同步会直接 type-check 报错）。
3. **决议核心**（`tagStyle/cascade.ts`）：
   - `cascadeEntriesForTag` 最前插入标签级：`resolveTagStyleList(t.tagStyleChain, 4, seen)`（level 4 > 线 3，跨级去重逻辑不变）；
   - `tagRefs` 引用元组补 `t.tagStyleChain` 引用与长度（换引用失效约定）；
   - `resolveTagCascadeOwners` 不用动（标签级无归属解析，直接取 `t` 自己的链）。
4. **UI**（`TextTagOptions.vue`）：参数区块上方加
   `TagStyleChainEditor :target="tag"` + `TagStyleCascadePreview`
   （两个共享组件直接复用；预览的 `describeTagStyleCascade` 需加
   `{ kind: 'tag', tag }` 目标，级别摘要最前插"本标签"层）。
5. **语义注记**：标签级链**不受支线规则影响**（它直接作用于这条标签
   本身，无"跟随主线"概念）；`TextTag.tagStyleParams` 已存在，与
   链正交，无需改动。
6. **测试**：`tagStyleLeveledChain.test.ts` 增例——标签级链最优先/
   跨级去重/标签级 defer 顺延/全缺省行为不变（等价 getActiveTagStyle）。

## 后续步骤

- 待办③（参数项来源/接管标注）的"来源样式"展示要覆盖新增的
  标签级（四级：标签/线/组/全局）。
- 落地后 `TextTagOptions` 的 `tagParamRows` 自动随之取标签级链
  （已走 `getTagStyleForTag`），无需另改。
