---
layout: post
title: 一分鐘切換成中文版 VSCode（完整圖文版）
category: development
tagline:
description: "一分鐘將 VS Code（Visual Studio Code）介面切換成中文的完整圖文教學，安裝官方繁體中文語言套件，並以 Configure Display Language 設定，快速把 VSCode 改為中文顯示。"
tags: [vscode, develop]
cssdemo:
jsdemo:
thumbnail:
photo: https://firebasestorage.googleapis.com/v0/b/casper-de5d5.appspot.com/o/images%2Fblog%2F201912%2Fvscode_chinese.png?alt=media&token=296ca914-6acb-4817-86d1-ec4c54240648
published: true
updated: 2026-12-31
---

雖然開發者都具有一定的英文閱讀能力，但如果在不熟悉的情況下，就比較難以快速上手一個新工具。如果要快速掌握一個完整的工具或技術，最好的方式還是先切換成熟悉的語言。

而 VSCode 雖然預設並無法直接切換語系，但官方有提供各國的語言套件，讓開發者可以自行選用。

## 切換成中文版

如果你對於 VSCode 有興趣，別因為 VSCode 預設開啟是英文版就急著關閉，預設雖然是使用英文版，也找不到語系切換的地方，但其實官方有提供中文版的套件安裝（為了讓 VSCode 輕量化，語系需要另外安裝）。

> 2026/12 更新：現在第一次開啟 VSCode 會先跳出登入 GitHub Copilot 的視窗，不需要的話按下 "Continue without Signing In"，再按 "Get Started" 就能繼續。

<img no-lazy src="https://img.casper.tw/images/2019/vscode/vscode_01.png" alt="">

畫面的左方功能列表中，可以找到 Extensions，點選後輸入 "Chinese" 即可搜尋到中文的相關語系，選擇中文（繁體）後頁面的右方即會出現相關介紹，此時按下 "Install" 就會安裝中文語系套件。

<img no-lazy src="https://img.casper.tw/images/2019/vscode/vscode_02.png" alt="">


安裝後系統會自動跳出提示，詢問是否切換成該語系，按下 Change Language and Restart（舊版的按鈕是 Yes），重新啟動後就會套用成中文版囉～

<img no-lazy src="https://img.casper.tw/images/2019/vscode/vscode_03.png" alt="">


不過人生中最怕的就是那個 "But"，如果沒有自動跳出右下方的提示該如何切換呢？另外 VSCode 如果更新時，可能也會再次切換為英文版，這時候就需要手動切換語系。

手動切換流程也並不複雜，可使用以下三個步驟手動切換
1. 按下 `ctrl + shift + P`（Mac 版請按下 `cmd + shift + P`）
2. 輸入 `configure display language`，選擇第一個 "Configure Display Language"
3. 選擇中文（繁體）的語系 "zh-tw"，還沒安裝的話會自動安裝，跳出視窗時按下 "Restart"，重新啟動後就會套用成中文版囉～

如果想換回英文版，一樣使用 "Configure Display Language"，選擇 "English (en)" 再重新啟動即可。

以下附上影片供參考

<video width="1920" height="1080" class="img-fluid" controls><source src="https://img.casper.tw/images/2019/vscode/vscode_中文化.mp4" type="video/mp4"></video>

