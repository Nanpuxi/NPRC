<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import donorsJson from '@/data/donate/donors.json';
import { sponsorWxName } from '../etc/routes/routesNames';

const router = useRouter()
function goSponsor() {
    router.replace({ name: sponsorWxName })
}

interface RawDonor {
    name: string
    amount: number
    remark?: string
}
interface Donor {
    name: string
    amount: number
    remark?: string | string[]
}
interface DonorsData {
    update_date: string
    donor_list: RawDonor[]
}

const donorsData = donorsJson as DonorsData
const updateDate = donorsData.update_date

const props = withDefaults(defineProps<{
    collapsible?: boolean
}>(), {
    collapsible: true
})

const expanded = ref(!props.collapsible)

const donors = computed<Donor[]>(() => {
    const merged = new Map<string, Donor>()
    for (const d of donorsData.donor_list) {
        const exist = merged.get(d.name)
        if (exist) {
            exist.amount += d.amount
            if (d.remark !== undefined) {
                if (Array.isArray(exist.remark)) exist.remark.push(d.remark)
                else exist.remark = exist.remark === undefined ? [d.remark] : [exist.remark, d.remark]
            }
            continue
        }
        merged.set(d.name, { name: d.name, amount: d.amount, remark: d.remark })
    }
    return [...merged.values()].sort((a, b) => {
        if (a.amount !== b.amount) return b.amount - a.amount
        return a.name.localeCompare(b.name)
    })
})
</script>

<template>
<div class="donor-list">
    <h2>感谢捐赠</h2>
    <div class="updateNote">当前名单更新于 {{ updateDate }}，可能存在滞后</div>
    <div class="listWrap" :class="{ collapsed: !expanded }">
        <div v-for="d in donors" :key="d.name" class="donor">
            <span class="name">{{ d.name }}</span>
            <span class="amount">￥{{ d.amount.toFixed(2) }}</span>
        </div>
        <button class="ok sponsorBtn" @click="goSponsor">前往资助</button>
        <div class="donorNote">
            本项目为免费公益性，衷心感谢以上捐赠者对运营开支作出的支持。<br/>
            名单按金额从高到低排序，金额相同时按昵称字典序排列。<br/>
            同名昵称的多次捐赠已合并计算。<br/>
            为保护隐私，要求匿名的以及未填写昵称的捐赠者不在名单中。<br/>
            如果名单有错漏，或是不希望被展示，请qq私聊：1783826971（Au）<br/>
            当前名单更新于 {{ updateDate }}，可能存在滞后
        </div>
        <div v-if="!expanded" class="fadeMask"></div>
    </div>
    <button v-if="collapsible" class="lite expandBtn" @click="expanded = !expanded">{{ expanded ? '收起▲' : '查看全部▼' }}</button>
</div>
</template>

<style scoped lang="scss">
.donor-list{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    border-radius: 10px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    padding: 16px;
    width: fit-content;
    margin: auto;
    h2{
        font-size: 18px;
        color: #999;
        margin: 0;
    }
}
.listWrap{
    position: relative;
    width: 100%;
    max-width: 400px;
    &.collapsed{
        max-height: 300px;
        overflow: hidden;
    }
}
.updateNote{
    font-size: 12px;
    color: #aaa;
}
.fadeMask{
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 60px;
    background: linear-gradient(to bottom, transparent, white);
    pointer-events: none;
}
.donor{
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 12px;
    border-bottom: 1px solid #eee;
    color: #333;
    font-size: 14px;
    .amount{
        color: #cf8a2e;
        font-weight: bold;
    }
}
.expandBtn{
    margin: auto;
    color: cornflowerblue;
}
.donorNote{
    font-size: 12px;
    color: #aaa;
    text-align: center;
    line-height: 1.6;
}
.sponsorBtn{
    display: block;
    margin: 10px auto 6px;
    padding: 3px 12px;
}
</style>
