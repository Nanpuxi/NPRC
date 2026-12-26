// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { configDefault, useConfigStore } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { sanitizeSave } from 'aarc-core/models/save/saveSanitize'
import { createTestPinia } from '../../helpers/piniaTestHelper'

describe('configStore 异常字段剔除（配合"修复存档"，防异常字段复活）', () => {
  beforeEach(() => {
    createTestPinia()
  })

  function saveWithConfig(config: Record<string, unknown>): any {
    return {
      idIncre: 1,
      points: [],
      lines: [],
      cvsSize: [100, 100],
      textTags: [],
      config,
      meta: { textTagIconsVersion: 1 },
    }
  }

  it('readConfigFromSave 应剔除 configDefault 之外的键', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({ bgColor: '#000', snapRayAnglesFoo: [1, 2, 3], staleFlag: true })
    cs.readConfigFromSave()
    expect(cs.config.bgColor).toBe('#000')
    expect('snapRayAnglesFoo' in cs.config).toBe(false)
    expect('staleFlag' in cs.config).toBe(false)
  })

  it('修复存档后 purgeUnknownConfigKeys + 写回，异常字段不应复活', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({ bgColor: '#000', junkField: 'evil' })
    cs.readConfigFromSave()
    // 模拟"修复存档"：存档侧剔除异常字段
    sanitizeSave(saveStore.save)
    expect('junkField' in saveStore.save!.config).toBe(false)
    // 运行中的 configStore 里仍有残留——不清理的话 writeConfigToSave 会把它写回存档
    cs.purgeUnknownConfigKeys()
    cs.writeConfigToSave()
    expect('junkField' in saveStore.save!.config).toBe(false)
    expect(saveStore.save!.config.bgColor).toBe('#000')
  })

  it('异常字段进入"活配置"（旧会话/旁路写入）时，仅 sanitize 无法阻止其写回，需 purge', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({ bgColor: '#000' })
    cs.readConfigFromSave()
    // 模拟异常字段经旧会话或旁路进入"活配置"，而存档侧副本已被修复清除
    ;(cs.config as any).junkField = 'evil'
    sanitizeSave(saveStore.save)
    cs.writeConfigToSave()
    expect((saveStore.save!.config as any).junkField).toBe('evil')
    // 修复动作：清理活配置后再写回即干净
    cs.purgeUnknownConfigKeys()
    cs.writeConfigToSave()
    expect('junkField' in saveStore.save!.config).toBe(false)
  })

  it('purgeUnknownConfigKeys 不影响合法字段与默认值', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({ lineWidth: 20 })
    cs.readConfigFromSave()
    ;(cs.config as any).customJunk = 1
    cs.purgeUnknownConfigKeys()
    expect('customJunk' in cs.config).toBe(false)
    expect(cs.config.lineWidth).toBe(20)
    expect(cs.config.ptStaSize).toBe(configDefault.ptStaSize)
  })
})
