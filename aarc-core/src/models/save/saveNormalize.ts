// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save, SaveMetaData } from "../save"
import { defaultDataSources } from "./defaultDataSources"
import { initFreshNewConfig, upgradeConfig } from "./upgrade/config"
import { freshNewLineStylesVersion, initFreshNewLineStyles, upgradeLineStyles } from "./upgrade/lineStyles"
import { freshNewPatternsVersion, initFreshNewPatterns, upgradePatterns } from "./upgrade/patterns"
import { freshNewTextTagIconsVersion, upgradeTextTagIcons } from "./upgrade/textTagIcons"

import { initFreshNewTextTags } from "./upgrade/textTags"
import { ensureValidCvsSize } from "./valid/cvsSize"
import { ensureValidIdIncre } from "./valid/idIncre"
import { ensureValidSliceEndpoints, removeInvalidSlices } from "./valid/slices"
import { healDanglingLinePts } from "./valid/linePts"
import { ensureValidDataSources } from "./valid/dataSources"
import { ensureValidSelectionGroups } from "./valid/selectionGroups"
import { healTurnRadiusPerLine } from "./valid/turnRadius"
import { healRunningDirPerLine } from "./valid/runningDir"
import { healStaNumberPerLine } from "./valid/staNumber"

export function normalizeSave(obj:any){
    let freshNew = false
    if(
        !(obj instanceof Object)
        || (obj instanceof Object && Object.keys(obj).length === 0))
    {
        obj = {}
        freshNew = true
    }
    const ownPropNames = Object.getOwnPropertyNames(obj)
    const fillDefault = (propName:keyof Save, mustBe:'array'|'object'|'number', defaultVal:object|number|(()=>object))=>{
        let needFill = false
        if(!ownPropNames.includes(propName))
            needFill = true
        else{
            const value = obj[propName]
            if(mustBe == 'array'){
                needFill = !(value instanceof Array)
            }else if(mustBe == 'object'){
                needFill = !(value instanceof Object) 
            }else if(mustBe == 'number'){
                needFill = !(typeof value === 'number')
            }
        }
        if(needFill){
            console.warn(`[规范化]属性"${propName}"缺失，已使用默认值补充`)
            if(typeof defaultVal === 'object' || typeof defaultVal === 'number')
                obj[propName] = defaultVal
            else
                obj[propName] = defaultVal()
        }
    }
    fillDefault('lines', 'array', [])
    fillDefault('points', 'array', [])
    fillDefault('cvsSize', 'array', [1000, 1000]),
    fillDefault('textTags', 'array', [])
    fillDefault('config', 'object', {})
    fillDefault('idIncre', 'number', 1)
    ensureValidDataSources(obj)
    ensureValidSelectionGroups(obj)
    ensureValidIdIncre(obj)
    //确认了idIncre有值后，才能进行下面的“全新存档初始化”步骤（会使idIncre自增）
    const getNewId = ()=>obj.idIncre++

    fillDefault('dataSources', 'array', defaultDataSources(getNewId)) // 添加默认的数据源

    if(freshNew){
        fillDefault('meta', 'object', getFreshNewMeta())
        initFreshNewLineStyles(obj, getNewId)
        initFreshNewConfig(obj)
        initFreshNewTextTags(obj, getNewId)
        initFreshNewPatterns(obj, getNewId)

    }else{
        fillDefault('meta', 'object', {})
    }
    // 旧存档未记录聊天开关时默认关闭
    if(obj.meta.chatEnabled === undefined)
        obj.meta.chatEnabled = false
    // 旧存档未记录多人协作开关时默认关闭
    if(obj.meta.collabEnabled === undefined)
        obj.meta.collabEnabled = false
    ensureValidCvsSize(obj)
    // 先清理线路点序列的悬空点id，再校验slice（slice端点有效性依赖line.pts内容，
    // 被清掉的id若被slice引用，由removeInvalidSlices一并移除）
    healDanglingLinePts(obj)
    ensureValidSliceEndpoints(obj)
    removeInvalidSlices(obj)
    upgradeLineStyles(obj, getNewId)
    upgradeConfig(obj)
    upgradeTextTagIcons(obj, getNewId)
    upgradePatterns(obj, getNewId)
    // 一些存档不知道哪来的point.key，给它删掉
    // 这里可以确定obj.points肯定是数组
    for(const p of obj.points){
        if(p && typeof p == 'object')
            delete p.key
    }
    // 自愈：清扫点上已不存在线路的按线路配置（垃圾数据兜底）
    healTurnRadiusPerLine(obj)
    healRunningDirPerLine(obj)
    healStaNumberPerLine(obj)
    
    return obj as Save
}

function getFreshNewMeta():SaveMetaData{
    return {
        lineStylesVersion: freshNewLineStylesVersion,
        textTagIconsVersion: freshNewTextTagIconsVersion,
        patternsVersion: freshNewPatternsVersion,
        chatEnabled: false,
        collabEnabled: false,
    }
}