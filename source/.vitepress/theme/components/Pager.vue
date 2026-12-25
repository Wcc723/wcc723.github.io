<script setup lang="ts">
// 分頁：上一頁、跳頁選單、下一頁。讀 frontmatter.pager，只有 1 頁時不輸出。
// 選單換頁用 location.href，跟站內其他連結一樣是整頁載入。
// 用滑鼠、手指選的，選了就換頁。鍵盤、報讀軟體改的值不換頁，出現「前往」，按它才去：
// Windows、Linux 的選單沒展開時，按一下方向鍵值就變了，馬上換頁的話一次只走得了一頁。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { pagerModel } from '../utils/pager.mjs'
import { toHref } from '../utils/format.mjs'

const props = defineProps<{ pager?: Record<string, unknown> | null }>()
const model = computed(() => pagerModel(props.pager))

const select = ref<HTMLSelectElement | null>(null)
/** 選好、還沒去的那一頁寫的字（「第 4 頁」） */
const picked = ref('')
/** 這次的選單是用滑鼠或手指打開的 */
let pointed = false

/** 選單改回現在這一頁 */
function reset() {
  picked.value = ''
  pointed = false
  if (select.value && model.value) select.value.selectedIndex = model.value.current - 1
}

/** 去選單現在寫的那一頁。先改回來再走：按上一頁回來時，選單不會停在剛才選的那一頁（停在那裡，再選同一頁沒有反應） */
function go() {
  const url = select.value?.value
  reset()
  if (url) window.location.href = url
}

function onChange() {
  const el = select.value
  if (!el || !model.value) return
  if (pointed) go()
  else picked.value = el.selectedIndex === model.value.current - 1 ? '' : el.selectedOptions[0].label
  pointed = false
}

// 打開又取消、去做別的事了：下一次改值要重新算。手機打開選單時整個視窗會失焦，焦點其實還在選單上，不能算
function onBlur() {
  setTimeout(() => {
    if (document.activeElement !== select.value) pointed = false
  })
}

// 瀏覽器自己還原選單（重新載入時照上次填的，或整頁從快取拿回來）也要改回現在這一頁
const onShow = (e: PageTransitionEvent) => {
  if (e.persisted) reset()
}
onMounted(() => {
  reset()
  window.addEventListener('pageshow', onShow)
})
onBeforeUnmount(() => window.removeEventListener('pageshow', onShow))
</script>

<template>
  <nav v-if="model" class="pager" aria-label="分頁">
    <a v-if="model.prevUrl" class="b3d-lite pager__btn" :href="toHref(model.prevUrl)" rel="prev">← 上一頁</a>
    <span v-else class="b3d-lite pager__btn is-disabled" aria-hidden="true">← 上一頁</span>
    <span class="pager__jump">
      <select ref="select" class="pager__select" aria-label="跳到指定頁" @pointerdown="pointed = true" @pointercancel="pointed = false" @keydown="pointed = false" @blur="onBlur" @change="onChange">
        <option v-for="o in model.options" :key="o.n" :value="toHref(o.url)" :selected="o.selected">{{ o.label }}</option>
      </select>
      <button v-if="picked" type="button" class="b3d-lite pager__go" :aria-label="`前往${picked}`" @click="go">前往</button>
      <span class="pager__total">共 {{ model.total }} 頁</span>
    </span>
    <a v-if="model.nextUrl" class="b3d-lite pager__btn" :href="toHref(model.nextUrl)" rel="next">下一頁 →</a>
    <span v-else class="b3d-lite pager__btn is-disabled" aria-hidden="true">下一頁 →</span>
  </nav>
</template>
