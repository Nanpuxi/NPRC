// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ColorPreset } from "aarc-core/models/save"
import { useConfigStore } from "aarc-core/models/stores/configStore"

type PresetName = '水系'|'绿地'|'岛屿'|'区域'

export function useColorPresetNames(){
    const cs = useConfigStore()
    const presets:{name:PresetName, colorHex:string, code:ColorPreset}[] = 
    [
        {name: '水系', colorHex:cs.config.colorPresetWater, code:ColorPreset.water},
        {name: '绿地', colorHex:cs.config.colorPresetGreenland, code:ColorPreset.greenland},
        {name: '岛屿', colorHex:cs.config.colorPresetIsland, code:ColorPreset.island},
        {name: '区域', colorHex:cs.config.colorPresetArea, code:ColorPreset.area}
    ]
    function getPresetNameByEnum(cp:ColorPreset|undefined):PresetName|undefined{
        let name = presets.find(x=>x.code===cp)?.name
        return name
    }
    function getPresetEnumByName(name:string|undefined):ColorPreset|undefined{
        let code = presets.find(x=>x.name===name)?.code
        return code
    }
    return { presets, getPresetNameByEnum, getPresetEnumByName }
}