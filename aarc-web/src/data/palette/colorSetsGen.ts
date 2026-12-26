// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import fs from 'fs'
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename)

const res:string[] = []
const resPath = join(__dirname, 'colorSets.ts')

res.push('//=======================================================')
res.push('//本文件为自动生成，请勿手动编辑，操作方法见同目录的README.md')
res.push('//=======================================================')
res.push('')
writeForSubDir('colorSetsSource')
fs.writeFileSync(resPath, res.join('\n'))

function writeForSubDir(subDirNamePure:string){
    const subDir = join(__dirname, subDirNamePure)
    if(!fs.existsSync(subDir))
        return
    // 遍历子目录下的所有文件
    const files = fs.readdirSync(subDir)
    const citiesHere:CityTemp[] = []
    for (const file of files) {
        if(!file.endsWith('.ts'))
            continue
        const priStr = file.split('-', 1).at(0)
        const restEnd = file.length - 3
        const rest = file.substring(4, restEnd)
        if(!priStr || !rest)
            continue
        const pri = parseInt(priStr)
        if(isNaN(pri))
            continue
        citiesHere.push({
            pri,
            dirName: subDirNamePure,
            displayName: rest,
            fileName: file,
            importName: `${subDirNamePure}_${pri}`
        })
    }
    citiesHere.sort((x,y)=> x.pri-y.pri)
    for (const city of citiesHere){
        res.push(`import ${city.importName} from './${subDirNamePure}/${city.fileName}'`)
    }
    res.push(`export default [`)
    for(const c of citiesHere){
        res.push(`    {name:'${c.displayName}', pri:${c.pri}, data:${c.importName}},`)
        }
    res.push(']')
    res.push('')
}

interface CityTemp{
    pri:number,
    dirName:string
    displayName:string,
    fileName:string,
    importName:string
}