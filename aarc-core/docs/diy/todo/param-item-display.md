# 待办：参数配置项写明来源样式与当前是否接管

> 推荐实施顺序：三待办中**最后一个做**（前置：①标签级链——级联
> 结构定型；②staStyle 取消静态近似——认领语义定型）。
> 状态：**已完成（2026-12-08）**——按本文实施要点落地：共享遍历器
> `recordCanvas/paramRowNotes.ts`（`collectStyleClaimNotes` 链序传播 +
> 行标注映射）；两侧 cascadeDescribe 各增 `*ClaimNotesFor*`
> （运行时探针判定）与 `*NameOf`（来源样式名）；两侧 registry 增
> `*RecsVersion`（shallowRef，sandboxHost 录制到达/图片补录/出错降级
> 时 bump）解决探针缓存的响应式刷新；`StyleParamsForm` 加 `rowNotes`
> prop（来源行 + 接管徽标 + 未接管置灰），四处接入点全部接线——
> 点/标签面板给出来源+接管，线/组面板（`StaStyleUnitParamsEditor`）
> 只给来源样式名（无单一单元实例，接管逐单元判定见点/标签面板）。
> 测试 `styleParamRowNotes.test.ts` 15 例全绿。
> 关联：TODO.txt 首条、../symmetry-sta-tag.md §3.1（已同步改写为
> "接管标注已落地"）/§5。

## 目标

每个参数配置项（参数表单的每一行）标明两件事：

1. **来源样式**：该参数由链上哪个样式声明（rows 产物已带
   `styleId`，取展示名即可）；
2. **当前是否接管**：该样式此刻是否实际认领本单元/本标签的绘制。

背景：标签侧参数面板取"链上全部样式的声明并集、不做认领过滤"，
用户无法判断某行参数对当前对象生不生效，曾实际造成困惑（全局
胶囊 + 线路描边场景下，面板显示的是链上兜底样式的参数）。

## 前提步骤

1. **待办①（tag-level-chain.md）落地**——"来源样式"要覆盖最终
   级联的全部层级（标签/线/组/全局，tagStyle；点/线/组/全局，
   staStyle），先做标注会在标签级加入后返工。
2. **待办②（sta-params-full-merge.md）落地**——"是否接管"的语义
   基础：参数恒参与合并后，"接管"纯为运行时绘制判定，与参数可达
   性解耦，标注口径唯一。
3. 确认探针设施可用：tagStyle `SandboxedTagStyle.peekTagClaim`
   （sandboxHost.ts:346）、staStyle `peekPointClaim`（scope.ts:161，
   经 `claimOf` 包装）；两者均可能返回 `'unknown'`（录制未到达/
   信息签名已变），UI 必须容错。

## 实施要点

1. **表单组件扩展**：`StyleParamsForm`（标签/点面板）与
   `StaStyleUnitParamsEditor`（线/组面板）每行加两行小字或徽标：
   来源样式 displayName + 接管状态（接管/未接管/未知）。
2. **接管判定用运行时探针，不用静态近似**：
   - tagStyle：对编辑中标签以 `peekTagClaim(collectTagInfo(t))`
     判定；`'unknown'` 显示"判定中"；
   - staStyle：点面板用 `peekPointClaim`；线/组面板没有现成
     单元实例，可先对"本级链第一个条目"近似展示或留空——标注
     粒度到"样式级"而非"参数级"（同一样式声明的多个参数共享
     同一接管结论）。
   - 非沙箱/内置样式探针返回 `'unknown'`：内置 default 恒接管，
     按样式类型给确定文案。
3. **样式未接管的行**：不隐藏（与待办②口径一致——参数仍可能经
   链顺延生效），仅置灰/标注"当前未接管，设置不生效"。
4. 四处接入点：TextTagOptions / ControlPointOptions /
   LineOptions / LineGroupConfig。

## 风险

- 探针依赖录制缓存状态：'unknown' 期间标注闪烁——用稳定文案
  （"判定中"）并在 recVersion 响应式更新后自然刷新（注册表版本
  已响应式化，2026-12-07 修复批次）。
- staStyle 线/组面板的"接管"没有单一时点实例（管辖多个点且各类别
  可能不同），v1 建议标注样式级结论并注明口径，不逐点展开。

## 后续步骤

- 无强后续依赖。可作为将来"参数总览/跨单元参数搜索"的展示基础。
- 落地后 `symmetry-sta-tag.md` §3.1 的"参数认领过滤"条目收尾为
  "两侧同口径：恒参与合并 + 接管标注"。
