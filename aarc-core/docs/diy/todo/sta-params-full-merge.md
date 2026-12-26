# 待办：staStyle 取消"参数跟随认领"静态近似——改为 tagStyle 口径（参数恒参与合并）

> 推荐实施顺序：三待办中**第二个做**（认领语义定型是待办③"是否接管"
> 标注的口径基础）。状态：**已完成（2026-12-07）**——按本文实施要点
> 全项落地；复现测试（2 例 it.fails）已翻转为普通 it，原"参数跟随认领"
> 组 7 例按新语义改写为 6 例（"恒参与合并"组），`staStyleLeveledParams.test.ts`
> 33 例全绿；`symmetry-sta-tag.md` §3.1 已改写为"两侧同口径"（§5 无与本项
> 相关的条目，未动）。
> 关联：leveled-chains.md §9.4（拍板 3 作废说明已追加）、
> ../symmetry-sta-tag.md §3.1（已同步改写）。

## 目标与决策

取消 `mergeLeveledStaStyleParams` 里 `levelClaimsCategory` 的静态
近似过滤，采用 **tagStyle 口径：参数恒参与合并**——点 ?? 线 ?? 组
逐键覆盖全部进 unit 值表；链是否认领某类别只影响**绘制归属**，不再
影响**参数可达性**。同名参数只被声明它的样式消费，未消费即无害
（tagStyle 自批次 G 起即此口径，见 TextTagOptions.vue 头注释
"v1 取并集不做认领过滤"）。

## 背景：静态近似为什么必须取消（不只是展示口径问题）

- **同类别内方向安全**：运行时认领（`ScopedStaStyle`，scope.ts:141）
  与静态判定同一谓词（`staScopeAllowed` 同一份 scopes 记录），且运行
  时还多未注册截断/defer 两道收窄——静态"不认领"⇒运行时真不画，
  过滤在此方向不误伤。
- **跨类别接管时功能性误伤**：传染（spread=cluster/link）让团级获胜
  样式接管成员点点级绘制，而成员参数合并按成员自身类别
  （'clusterMember'）过滤——获胜样式来自"只勾选 cluster 未勾选
  clusterMember"的层时，**该层参数被滤掉，实际在画的样式拿不到本层
  参数**，用户只能退到点级逐点设置。静态判定按"单元自身类别"推断
  绘制者，而传染让绘制者来自另一类别，两者结构性错位，静态永远追
  不上运行时 defer。
- 复现测试即按此场景编写（见下）。

## 复现测试（已落地）

`src/tests/unit/cvs/staStyleLeveledParams.test.ts` 新增 describe
**"静态近似误伤复现"**，两个 `it.fails` 用例：

1. 线链 scope 取消 `clusterMember`、设线级参数 → 断言
   `mergeLeveledStaStyleParams(pt, 'clusterMember')` 仍返回线参数
   （现行实现返回 undefined——预期失败）；
2. 组链取消 `singlePtTransfer` 的同类断言。

`it.fails` 语义：现行 buggy 行为下断言不成立 = 测试"通过"（标记为
expected fail）；按本待办修复后断言转真，vitest 会报"预期失败却
通过"——**这是翻转信号**：届时把这两个 `it.fails` 改成普通 `it`。

## 前提步骤

1. 复现测试已在工作区（随本批文档一并提交），先确认
   `staStyleLeveledParams.test.ts` 输出 "2 expected fail"。
2. 盘点需随语义**改写**的既有测试：`参数跟随认领` describe 现有
   7 例（staStyleLeveledParams.test.ts:252-322）按新语义全部翻转
   ——取消勾选后参数仍参与合并；`collectClusterInfo` 成员重过滤
   那例（同文件:324）同样翻转。
3. 与用户对齐存量渲染变化（见"风险"）。

## 实施要点

1. `owner.ts`：`mergeLeveledStaStyleParams` 删除
   `levelClaimsCategory` 三处过滤调用，`category` 形参随之移除；
   函数头注释改写（原 2026-11-13 修订拍板作废说明）。
2. `levelClaimsCategory` 函数本体：随调用方消失一并删除
   （待办③若需"是否接管"展示，应改运行时 peek 探针而非复用本
   静态判定——见 sta-param-item-display.md）。
3. 调用点更新：`collect.ts`（点级与团级两处，
   `staPointScopeKey`/`staClusterScopeKey` 的传参随之删除）、
   `mergeLeveledStaStyleParams` 的 memo 条目 `category` 字段。
4. 既有测试按新语义改写（7+1 例）+ 复现用例翻转为普通 `it`。
5. 文档同步：`leveled-chains.md` §9.4 拍板记录追加作废说明；
   `../symmetry-sta-tag.md` §3.1 改为"两侧同口径（恒参与合并）"。

## 风险

- **存量存档渲染可能变化**：此前被过滤跳过的层参数将开始生效
  （某层对某类别未勾选但设了参数、且该参数名被实际绘制样式声明）。
  语义上这正是修复意图（参数可达性恢复），属可接受的行为修正；
  但需在提交信息中明确告知，便于排查"渲染变了"的反馈。
- undo/协作/diff 无结构变更（纯决议语义，存档字段不动）。

## 后续步骤

- 待办③（参数项来源/接管标注）的"是否接管"展示：语义定型后即可
  基于运行时探针实现，不再有"静态近似 vs 运行时"的双口径。
- `symmetry-sta-tag.md` §3.1 与 §5（已知不对齐清单）更新。
