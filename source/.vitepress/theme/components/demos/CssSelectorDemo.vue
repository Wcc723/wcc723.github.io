<script setup>
// 〈CSS 選取器(基本篇) - CSS Selector〉/development/2021/09/11/css-selector/ 文末的「CSS Selector 實戰練習」。
// 原本寫在文章 HTML 區塊裡的 <script>（Vue 會把它丟掉），搬進 onMounted 執行；
// 被選到的元素加上 .outline，樣式在文章的 <style scoped> 裡。
import { onMounted } from 'vue'

onMounted(() => {
  const input = document.querySelector('#selectorPractice')
  const code = document.querySelector('#preBlock')
  const card = document.querySelector('#demo')
  let framed = []
  // iPhone 的鍵盤會把直引號換成彎引號，彎引號在選取器裡沒有作用。直引號裡面的字、跳脫的字是要找的內容，不換
  const straight = (s) => s.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\\.|[“”„‟]|[‘’‚‛]/gs, (m) => (/^[“”„‟]$/.test(m) ? '"' : /^[‘’‚‛]$/.test(m) ? "'" : m))
  function frame() {
    const selector = straight(input.value)
    let found = []
    // 只找練習卡片裡面的，有逗號的每一段都一樣。打到一半還不成立就先不動，留著上一次框的
    try {
      if (selector.trim()) found = [...card.querySelectorAll(selector)]
    } catch {
      return
    }
    code.textContent = `document.querySelectorAll(${selector});`
    framed.forEach((el) => el.classList.remove('outline'))
    found.forEach((el) => el.classList.add('outline'))
    framed = found
  }
  // 貼上、語音輸入、鍵盤的建議字都不會放開按鍵，所以聽 input
  input.addEventListener('input', frame)
  frame()
})
</script>

<!-- 不輸出元素，只留一個註解節點。空的 <template> 在 SSR 什麼都不輸出，瀏覽器端卻是一個註解節點，hydration 會對不上 -->
<template><span v-if="false" /></template>
