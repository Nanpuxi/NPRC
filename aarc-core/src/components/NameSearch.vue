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
import { computed, onMounted, useTemplateRef, ref, watch } from 'vue';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useCvsFrameStore } from 'aarc-core/models/stores/cvsFrameStore';
import { ControlPoint,ControlPointSta,Line,LineType } from 'aarc-core/models/save';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { storeToRefs } from 'pinia';
import { searchMarkForEmptyName, useNameSearchStore } from 'aarc-core/models/stores/nameSearchStore';
import { useStaClusterStore } from 'aarc-core/models/stores/saveDerived/staClusterStore';
import { useLineStateStore } from 'aarc-core/models/stores/saveDerived/state/lineStateStore';
import { useLineFocusorStore } from 'aarc-core/models/stores/utils/lineFocusorStore';

const saveStore = useSaveStore();
const lineStateStore = useLineStateStore()
const envStore = useEnvStore();
const staClusterStore = useStaClusterStore()
const cvs = useCvsFrameStore();
const lineFocusorStore = useLineFocusorStore()

const searchInput = useTemplateRef('searchInput')
const nameSearchStore = useNameSearchStore()
const { show, searchText, showResults } = storeToRefs(nameSearchStore)

// 当前选中的结果索引
const selectedIndex = ref(-1)
const maxResultCount = 1000
const isMatchingEmpty = computed(() => searchText.value === searchMarkForEmptyName)

// 匹配逻辑：name 或 nameS 包含搜索串（不区分大小写）
const resultsRaw = computed(() => {
  const q = searchText.value?.trim();
  if(!q) return [];
  const s = q.toLowerCase();
  const pts = saveStore.save?.points || [];
  const matched = pts.filter(pt=>{
    if(pt.sta !== ControlPointSta.sta) return false
    const name = pt.name ?? ''
    const nameS = pt.nameS ?? ''
    if(isMatchingEmpty.value && !name){
      const cluster = staClusterStore.getStaClusterById(pt.id)
      return cluster.every(p => !p.name)
    }
    return name.toLowerCase().includes(s) || nameS.toLowerCase().includes(s);
  })
  return matched;
});

// 线路匹配：name 或 nameSub 包含搜索串（不区分大小写）；伪线排除口径与站点一致
const lineResultsRaw = computed<Line[]>(() => {
  const q = searchText.value?.trim();
  if(!q || isMatchingEmpty.value) return [];
  const s = q.toLowerCase();
  return (saveStore.save?.lines ?? []).filter(l =>
    !l.isFake
    && ((l.name ?? '').toLowerCase().includes(s) || (l.nameSub ?? '').toLowerCase().includes(s)))
})

type SearchResult =
  | { kind: 'pt', pt: ControlPoint }
  | { kind: 'line', line: Line }

const results = computed<SearchResult[]>(()=>{
  const pts = resultsRaw.value.slice(0, maxResultCount)
    .filter(x=>getPtLines(x).length>0)
    .map(pt => ({ kind: 'pt', pt }) as const)
  const lines = lineResultsRaw.value.slice(0, maxResultCount)
    .map(line => ({ kind: 'line', line }) as const)
  return [...pts, ...lines]
})

// 监听搜索结果变化，重置选中索引
watch(results, () => {
  selectedIndex.value = -1
})

function resultElId(r:SearchResult){
  return r.kind === 'pt' ? `resultElId_${r.pt.id}` : `resultLineElId_${r.line.id}`
}

// 监听选中索引变化，确保选中元素在视图内
watch(selectedIndex, (newIndex) => {
  if (newIndex >= 0 && newIndex < results.value.length) {
    const elementId = resultElId(results.value[newIndex])
    const selectedElement = document.getElementById(elementId)
    if (selectedElement) {
      selectedElement.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }
})

function centerOnPt(pt:ControlPoint){
  cvs.focusViewToPos(pt.pos)
  envStore.activePt = pt;
  envStore.cursorPos = [...pt.pos]
  nameSearchStore.toggleShow(false)
}

// 点击线路结果：触发“定位-列表位置”（侧栏线路列表定位），同时选中线路并把视角移到其第一个站
function centerOnLine(line:Line){
  lineFocusorStore.focusLine(line)
  envStore.focusLineView(line)
  nameSearchStore.toggleShow(false)
}

function activateResult(r:SearchResult){
  if(r.kind === 'pt')
    centerOnPt(r.pt)
  else
    centerOnLine(r.line)
}

const keyboardInCharge = ref(false)

// 处理键盘导航
function handleKeyDown(event: KeyboardEvent) {
  if (!showResults.value || results.value.length === 0)
    return
  keyboardInCharge.value = true
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      selectedIndex.value = (selectedIndex.value + 1) % results.value.length
      break
    case 'ArrowUp':
      event.preventDefault()
      selectedIndex.value = selectedIndex.value <= 0 ? results.value.length - 1 : selectedIndex.value - 1
      break
    case 'Enter':
      event.preventDefault()
      if (selectedIndex.value >= 0 && selectedIndex.value < results.value.length) {
        activateResult(results.value[selectedIndex.value])
      } else if (results.value.length > 0) {
        // 如果没有选中任何结果，按回车键默认选中第一个结果
        activateResult(results.value[0])
      }
      break
  }
}

// 辅助：获取该站所属线路信息（name + color）
function getPtLines(pt:ControlPoint){
  const cluster = staClusterStore.getStaClusterById(pt.id)
  const stationIds = cluster.map(sta => sta.id);
  const lines =[...new Set(stationIds.flatMap(id => 
    saveStore.getLinesByPt(id) ?? []
  ))]
  return lines.filter(x=>!x.isFake).map((l:Line)=>({
    id: l.id,
    name: l.name || '',
    color: lineStateStore.getLineActualColorById(l.id) || l.color || '#000',
  }))
}

onMounted(()=>{
  if(!searchInput.value)
    throw new Error('searchInput 获取失败')
  nameSearchStore.init(searchInput.value)
  // 添加键盘事件监听
  searchInput.value.addEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <div class="bangPanel searchStation" :class="{retracted:!show}">
    <input
      ref="searchInput"
      v-model="searchText"
      class="searchInput"
      placeholder="搜索站名/线路名"
    />
    <div v-if="showResults" class="resultsPanel" @mousemove="keyboardInCharge=false">
      <div v-if="results.length === 0" class="noRes">未找到{{ isMatchingEmpty?'无名':'相关' }}站点或线路</div>
      <div class="resList">
        <div v-if="results.length > 5" class="resItemCount">
          共{{ resultsRaw.length + lineResultsRaw.length }}个结果{{
            resultsRaw.length + lineResultsRaw.length > maxResultCount ? `，仅显示前${maxResultCount}个` : ''
          }}
        </div>
        <div
          v-for="(r, index) in results"
          :key="r.kind === 'pt' ? r.pt.id : `line_${r.line.id}`"
          :id="resultElId(r)"
          class="resItem"
          :class="{ selected: index === selectedIndex }"
          @click="activateResult(r)"
          @mouseenter="()=>{!keyboardInCharge && (selectedIndex=index)}"
        >
          <template v-if="r.kind === 'pt'">
            <div class="resMain">
              <div class="resName">{{ r.pt.name ?? '<未命名>' }}</div>
              <div class="resNameS">{{ r.pt.nameS ?? '' }}</div>
            </div>
            <div class="resLines">
              <template v-for="ln in getPtLines(r.pt)">
                <span class="lineBadge" :style="{ backgroundColor: ln.color }" :title="ln.name"></span>
              </template>
            </div>
          </template>
          <template v-else>
            <div class="resMain">
              <div class="resName lineResName">
                <span class="lineBadge" :style="{ backgroundColor: lineStateStore.getLineActualColorById(r.line.id) || r.line.color || '#000' }"></span>
                <span>{{ r.line.name || '<未命名>' }}</span>
              </div>
              <div class="resNameS">{{ r.line.nameSub ?? '' }}</div>
            </div>
            <div class="resLines lineResHint">{{ r.line.type === LineType.terrain ? '地形' : '线路' }}</div>
          </template>
        </div>
        <div v-if="results.length > 5" class="resItemCount">提示：PC端可使用键盘上下Enter键导航</div>
        <div v-if="results.length == 0" class="resItemCount">提示：伪线站点与伪线不计入搜索结果</div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.searchStation{
  .searchInput{
    width: 300px;
    border: none;
    margin: 0px;
  }
  .resultsPanel{
    position: absolute;
    margin-top:4px;
    width: 300px;
    max-height: 300px;
    overflow: auto;
    background: white;
    border-radius: 6px;
    box-shadow: 0px 4px 12px rgba(0,0,0,0.4);
    border: 1px solid #e6e6e6;
    .noRes{
      color:#666;
      padding: 12px;
      font-size: 14px;
    }
    .resList{
      display:flex;
      flex-direction:column;
    }
    .resItem{
      display:flex;
      justify-content:space-between;
      align-items:center;
      padding:8px 10px;
      cursor: pointer;
      gap:10px;
      border-top: 1px solid #f3f3f3;
      &:hover{
        background: #f6f8ff;
      }
      &.selected{
        background: #ddd;
      }
      .resMain{
        flex-shrink: 0;
        max-width: 140px;
        display:flex;
        flex-direction:column;
        .resName, .resNameS{
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .resName{
          font-weight:600;
          font-size:14px;
          color:#222;
        }
        .resNameS{
          font-size:12px;
          color:#666;
        }
      }
      .resLines{
        min-width: 0px;
        flex-shrink: 1;
        overflow-x: auto;
        display:flex;
        gap:4px;
        align-items:center;
        .lineBadge{
          width:14px;
          height:14px;
          border-radius:1000px;
          display:inline-block;
          box-shadow: 0 0 0 1px rgba(0,0,0,0.06) inset;
        }
        &.lineResHint{
          color: #aaa;
          font-size: 12px;
          flex-shrink: 0;
        }
      }
      .lineResName{
        display:flex;
        align-items:center;
        gap:6px;
        .lineBadge{
          width:12px;
          height:12px;
          border-radius:1000px;
          display:inline-block;
          box-shadow: 0 0 0 1px rgba(0,0,0,0.06) inset;
          flex-shrink: 0;
        }
      }
    }
    .resItemCount{
      text-align: center;
      color: #aaa;
      font-size: 12px;
      padding: 4px 0px;
      border-top: 1px solid #f3f3f3;
      &:first-child{
        border-top: 0px;
      }
    }
  }
}
</style>