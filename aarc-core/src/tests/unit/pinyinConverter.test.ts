// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 移植自原后端 AARC.Utils.Test/PinyinConverterTests.cs（后端实现已下线，用例保留为规格）。
 * 预期值基于本地库实测：pinyin-pro 整段调用（词组感知）、to-jyutping 去调号，
 * 与 EzPinyin/Jyutping 语义对齐（无声调、ü→v/üe→ue）。
 * 注：EzPinyin 的"逐字默认读音、非词组感知"语义已废弃（2026-12 起改词组感知，
 * 见"重庆"用例：chong qing）。
 */
import { describe, expect, it } from 'vitest';
import {
    convertPinyinLocal,
    PinyinCaseType,
    PinyinVariantType,
    PinyinUStyle,
    PINYIN_CONVERT_MAX_LENGTH,
} from 'aarc-core/components/composables/pinyinConverter';

const mandarinConvert = async (s: string) =>
    (await convertPinyinLocal(s, { caseType: PinyinCaseType.AllLower, spaceBetweenChars: true }))!.split(' ');
const cantoneseConvert = async (s: string) =>
    (await convertPinyinLocal(s, {
        variantType: PinyinVariantType.Cantonese,
        caseType: PinyinCaseType.AllLower,
        spaceBetweenChars: true,
    }))!.split(' ');

describe('基础转换', () => {
    it('逐字无声调', async () => {
        expect(await mandarinConvert('中国')).toEqual(['zhong', 'guo']);
    });
    it('多音字词组感知（pinyin-pro 整段调用，词库取音）', async () => {
        expect(await mandarinConvert('重庆')).toEqual(['chong', 'qing']);
    });
    it('粤语返回无调号 jyutping', async () => {
        expect(await cantoneseConvert('中国')).toEqual(['zung', 'gwok']);
    });
    it('ü 记法对齐 EzPinyin（女→nv、略→lue、虐→nue）', async () => {
        expect(await mandarinConvert('女略虐')).toEqual(['nv', 'lue', 'nue']);
    });
    it('ü 记法可配置：绿 lu/lü/lv', async () => {
        expect(await mandarinConvert('绿')).toEqual(['lv']); // 缺省 = V
        expect(await convertPinyinLocal('绿', { uStyle: PinyinUStyle.U })).toBe('Lu');
        expect(await convertPinyinLocal('绿', { uStyle: PinyinUStyle.Umlaut })).toBe('Lü');
        expect(await convertPinyinLocal('绿', { uStyle: PinyinUStyle.V })).toBe('Lv');
    });
    it('üe 记法可配置：略 lue/lüe/lve', async () => {
        expect(await mandarinConvert('略')).toEqual(['lue']); // 缺省 = U
        expect(await convertPinyinLocal('略', { ueStyle: PinyinUStyle.U })).toBe('Lue');
        expect(await convertPinyinLocal('略', { ueStyle: PinyinUStyle.Umlaut })).toBe('Lüe');
        expect(await convertPinyinLocal('略', { ueStyle: PinyinUStyle.V })).toBe('Lve');
    });
    it('uStyle 与 ueStyle 互不干扰', async () => {
        expect(await convertPinyinLocal('绿略', { uStyle: PinyinUStyle.U, ueStyle: PinyinUStyle.V }))
            .toBe('LuLve');
    });
});

describe('CaseType 行为', () => {
    it.each([
        [PinyinCaseType.Pascal, 'ZhongGuo'],
        [PinyinCaseType.AllUpper, 'ZHONGGUO'],
        [PinyinCaseType.AllLower, 'zhongguo'],
        [PinyinCaseType.FirstUpper, 'Zhongguo'],
    ])('中国 → %s', async (caseType, expected) => {
        expect(await convertPinyinLocal('中国', { caseType })).toBe(expected);
    });
});

describe('SpaceBetweenChars 行为', () => {
    it('Pascal + 字间空格', async () => {
        expect(await convertPinyinLocal('中国', { caseType: PinyinCaseType.Pascal, spaceBetweenChars: true })).toBe('Zhong Guo');
    });
    it('AllLower + 字间空格', async () => {
        expect(await convertPinyinLocal('中国', { caseType: PinyinCaseType.AllLower, spaceBetweenChars: true })).toBe('zhong guo');
    });
});

describe('VariantType 行为', () => {
    it('粤语默认 Pascal', async () => {
        expect(await convertPinyinLocal('中国', { variantType: PinyinVariantType.Cantonese })).toBe('ZungGwok');
    });
    it('粤语 AllLower + 字间空格', async () => {
        expect(await convertPinyinLocal('你好', {
            variantType: PinyinVariantType.Cantonese,
            caseType: PinyinCaseType.AllLower,
            spaceBetweenChars: true,
        })).toBe('nei hou');
    });
});

describe('中英文分段', () => {
    it('非中文段 as-is，段间空格连接', async () => {
        expect(await convertPinyinLocal('我love你', {})).toBe('Wo love Ni');
    });
    it('spaceBetweenMixed 关闭时段间不加空格', async () => {
        expect(await convertPinyinLocal('我love你', { spaceBetweenMixed: false })).toBe('WoloveNi');
        expect(await convertPinyinLocal('abc中国', { caseType: PinyinCaseType.AllLower, spaceBetweenMixed: false })).toBe('abczhongguo');
    });
    it('spaceBetweenMixed 不影响字间空格', async () => {
        expect(await convertPinyinLocal('我love你', { spaceBetweenChars: true, spaceBetweenMixed: false })).toBe('WoloveNi');
        expect(await convertPinyinLocal('我爱你', { spaceBetweenChars: true, spaceBetweenMixed: false })).toBe('Wo Ai Ni');
    });
    it('纯 ASCII as-is', async () => {
        expect(await convertPinyinLocal('hello123', {})).toBe('hello123');
    });
    it('空串返回空串', async () => {
        expect(await convertPinyinLocal('', {})).toBe('');
    });
    it('FirstUpper 仅第一段大写', async () => {
        // 中国(第一段,Pascal) a(非中文,as-is) 人(其后段,lower)
        expect(await convertPinyinLocal('中国a人', { caseType: PinyinCaseType.FirstUpper })).toBe('Zhongguo a ren');
    });
    it('FirstUpper 非中文首段消耗 isFirstSeg', async () => {
        // "a中国" 首个中文段不再视为第一段，整体小写
        expect(await convertPinyinLocal('a中国', { caseType: PinyinCaseType.FirstUpper })).toBe('a zhongguo');
    });
    it('WordsFirstUpper 每段各视作一个词', async () => {
        // 与 FirstUpper 不同：每个中文段都首字母大写，不只看位置
        expect(await convertPinyinLocal('中国a人', { caseType: PinyinCaseType.WordsFirstUpper })).toBe('Zhongguo a Ren');
        expect(await convertPinyinLocal('李家村', { caseType: PinyinCaseType.WordsFirstUpper })).toBe('Lijiacun');
    });
    it('WordsFirstUpper 与规则段搬移组合（规则段不消耗首段资格）', async () => {
        // 目标效果：东$:^East，李家村东 → East Lijiacun
        expect(await convertPinyinLocal('李家村东', { rules: { '东$': '^East' }, caseType: PinyinCaseType.WordsFirstUpper })).toBe('East Lijiacun');
    });
    it('WordsFirstUpper 字间空格开启时逐词大写', async () => {
        expect(await convertPinyinLocal('李家村', { caseType: PinyinCaseType.WordsFirstUpper, spaceBetweenChars: true })).toBe('Li Jia Cun');
    });
});

describe('规则匹配', () => {
    it('整词命中 as-is', async () => {
        expect(await convertPinyinLocal('我的中国', { rules: { '中国': 'Middle' } })).toBe('WoDe Middle');
    });
    it('逐字规则值 as-is', async () => {
        expect(await convertPinyinLocal('中国', { rules: { '中': 'ZHONG', '国': 'GUO2' } })).toBe('ZHONG GUO2');
    });
    it('最长匹配优先', async () => {
        expect(await convertPinyinLocal('长Long文', { rules: { '长Long': 'C' } })).toBe('C Wen');
    });
    it('规则 + 其余中文转换', async () => {
        expect(await convertPinyinLocal('重庆', { rules: { '重': 'chong' } })).toBe('chong Qing');
    });
});

describe('规则 Key 的 ^ $ 锚定', () => {
    it('^ 仅开头、$ 仅结尾整段相等', async () => {
        // 老 命中头部规则；大的人 未在结尾整体匹配 大$，作为中文段整体转换
        expect(await convertPinyinLocal('老大的人', { rules: { '^老': 'Lao', '大$': 'Da' } })).toBe('Lao DaDeRen');
    });
    it('$ 仅在结尾命中', async () => {
        expect(await convertPinyinLocal('人大', { rules: { '大$': 'Da', '^老': 'Lao' } })).toBe('Ren Da');
    });
    it('^x$ 需全串相等', async () => {
        expect(await convertPinyinLocal('老', { rules: { '^老$': 'Lao' } })).toBe('Lao');
        expect(await convertPinyinLocal('老人', { rules: { '^老$': 'Lao' } })).toBe('LaoRen');
    });
});

describe('规则 Value 的 ^ $ 定位', () => {
    it('头/尾段搬移', async () => {
        expect(await convertPinyinLocal('华中国夏', { rules: { '中': '^Pre', '国': 'Post$' } })).toBe('Pre Hua Xia Post');
    });
    it('多个头部值按命中顺序排列', async () => {
        expect(await convertPinyinLocal('中国', { rules: { '中': '^A', '国': '^B' } })).toBe('A B');
    });
    it('规则段与字间空格共存', async () => {
        expect(await convertPinyinLocal('你好', { rules: { '好': 'x' }, spaceBetweenChars: true })).toBe('Ni x');
    });
});

describe('规则 Value 的 _ 强制空格标记', () => {
    it('中英空格关闭时按标记补空格', async () => {
        expect(await convertPinyinLocal('中山公园', { rules: { '公园': '_Park' }, spaceBetweenMixed: false })).toBe('ZhongShan Park');
        expect(await convertPinyinLocal('公园东', { rules: { '公园': 'Park_' }, spaceBetweenMixed: false })).toBe('Park Dong');
        expect(await convertPinyinLocal('去公园玩', { rules: { '公园': '_Park_' }, spaceBetweenMixed: false })).toBe('Qu Park Wan');
    });
    it('中英空格开启时标记被消费且不产生双空格', async () => {
        expect(await convertPinyinLocal('中山公园', { rules: { '公园': '_Park_' } })).toBe('ZhongShan Park');
    });
    it('词中下滑线原样保留', async () => {
        expect(await convertPinyinLocal('中山公园', { rules: { '公园': 'My_Park' }, spaceBetweenMixed: false })).toBe('ZhongShanMy_Park');
    });
    it('与 ^ $ 定位标记组合', async () => {
        // 东$:^East_ → 尾部命中搬移到头部，右侧强制空格
        expect(await convertPinyinLocal('李家村东', { rules: { '东$': '^East_' }, spaceBetweenMixed: false })).toBe('East LiJiaCun');
    });
    it('标记边界：首尾解析后无残留', async () => {
        expect(await convertPinyinLocal('公园', { rules: { '公园': '_' }, spaceBetweenMixed: false })).toBe(' ');
        expect(await convertPinyinLocal('公园', { rules: { '公园': '__A__' }, spaceBetweenMixed: false })).toBe(' A ');
    });
});

describe('规则 Key 边界', () => {
    it('空/纯空白键被剔除（防死循环）', async () => {
        // 无有效目标，中国 转换、"  x" 非中文段 as-is，段间空格连接
        expect(await convertPinyinLocal('中国  x', { rules: { '  ': 'SP', '': 'EMPTY' } })).toBe('ZhongGuo   x');
    });
});

describe('元音开头分隔号（vowelApostrophe）', () => {
    it('缺省开启：元音开头的音节前补分隔号', async () => {
        expect(await convertPinyinLocal('西安', {})).toBe("Xi'An");
        expect(await convertPinyinLocal('东欧', {})).toBe("Dong'Ou");
    });
    it.each([
        [PinyinCaseType.Pascal, "Xi'An"],
        [PinyinCaseType.AllUpper, "XI'AN"],
        [PinyinCaseType.AllLower, "xi'an"],
        [PinyinCaseType.FirstUpper, "Xi'an"],
        [PinyinCaseType.WordsFirstUpper, "Xi'an"],
    ])('各大小写下均保留分隔号（%s）', async (caseType, expected) => {
        expect(await convertPinyinLocal('西安', { caseType })).toBe(expected);
    });
    it('关闭后不补分隔号', async () => {
        expect(await convertPinyinLocal('西安', { vowelApostrophe: false })).toBe('XiAn');
    });
    it('字间空格开启时不需要分隔号', async () => {
        expect(await convertPinyinLocal('西安', { spaceBetweenChars: true })).toBe('Xi An');
        expect(await convertPinyinLocal('西安', { spaceBetweenChars: true, vowelApostrophe: true })).toBe('Xi An');
    });
    it('非元音开头的音节不补分隔号', async () => {
        expect(await convertPinyinLocal('中国', {})).toBe('ZhongGuo');
    });
    it('分隔号不出现在首音节', async () => {
        // 俄=e 在首音节，即便元音开头也不补分隔号
        expect(await convertPinyinLocal('俄国', {})).toBe('EGuo');
    });
});

describe('长度校验（原 Controller 侧）', () => {    it('超长返回 null', async () => {
        const long = '中'.repeat(PINYIN_CONVERT_MAX_LENGTH + 1);
        expect(await convertPinyinLocal(long, {})).toBeNull();
    });
    it('恰好 50 字不超长', async () => {
        expect(await convertPinyinLocal('中'.repeat(PINYIN_CONVERT_MAX_LENGTH), {})).not.toBeNull();
    });
});
