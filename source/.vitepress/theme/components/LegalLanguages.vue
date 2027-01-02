<script setup lang="ts">
// 隱私權頁最上面的外語連結。資料是 frontmatter.legalLanguages（lib/site-shell.mjs 的 legalLanguages()），這裡只顯示。
// 說明用英文：要看這一行的是不懂中文的人，懂中文的人直接往下讀。
// 手機最多兩排：INLINE_MAX 種以內全部列出來；超過就留第一個（English），其他收進 <details>，沒有 JS 也能展開。
import { computed } from 'vue'

interface Language {
  code: string
  href: string
  autonym: string
  htmlLang: string
  hreflang: string
}

const INLINE_MAX = 5

const props = defineProps<{ items: Language[] }>()
const folded = computed(() => props.items.length > INLINE_MAX)
const inline = computed(() => (folded.value ? props.items.slice(0, 1) : props.items))
const more = computed(() => (folded.value ? props.items.slice(1) : []))
</script>

<template>
  <nav class="legal-langs" lang="en" aria-label="Privacy policy in other languages">
    <svg class="legal-langs__globe" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z" /></svg>
    <span v-if="!folded" class="legal-langs__label">Other languages:</span>
    <a v-for="item in inline" :key="item.code" class="legal-langs__link" :href="item.href" :hreflang="item.hreflang" :lang="item.htmlLang">{{ item.autonym }}</a>
    <details v-if="folded" class="legal-langs__more">
      <summary class="legal-langs__btn">Other languages ({{ more.length }})<svg class="legal-langs__chev" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg></summary>
      <ul class="legal-langs__list">
        <li v-for="item in more" :key="item.code"><a class="legal-langs__link" :href="item.href" :hreflang="item.hreflang" :lang="item.htmlLang">{{ item.autonym }}</a></li>
      </ul>
    </details>
  </nav>
</template>
