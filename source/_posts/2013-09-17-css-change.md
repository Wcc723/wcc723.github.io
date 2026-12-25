---
layout: post
title: CSS沒有極限 - CSS 的改變
category: css
tagline: 
thumbnail: https://img.casper.tw/images/20130917rwd.png
cssdemo: 2013-autumn-https
tags: [sass, css]
---

<p>本篇內容同步發表於<a href="http://ashareaday.wcc.tw/#2013-09-17">http://ashareaday.wcc.tw/#2013-09-17</a> (建議使用Chrome瀏覽器)</p>
<p>CSS是用來決定網頁的顏色、字型、排版等顯示的特性，現在除了以上功能外，CSS3增加了更多的效果，不僅可以增加網頁的閱讀性，還可以吸引使用者的目光。而許多的改變，正在影響著CSS的進化。</p>
<!-- more -->
<h3>裝置的改變</h3>
<img src="https://img.casper.tw/images/20130917rwd.png" alt="">
<p><em>圖片來源 : <a href="http://johnpolacek.github.io/scrolldeck.js/decks/responsive/" target="_blank">http://johnpolacek.github.io/scrolldeck.js/decks/responsive/</a></em></p>
<p>自從蘋果發表了第一台iphone以來，就代表了行動裝置的時代的來臨。每個使用者都很開心地在小小的畫面上滑來滑去，但每次的滑動，都是工程師的心血。而在幕後的工程師，小心翼翼的測試每一種的裝置，是否可以正常的瀏覽所設計的頁面，深怕使用者在使用時說了一聲：「靠杯，怎麼看不到。」，就再也不回頭欣賞這心血的結晶。</p>
<p>過去網頁製作只要桌上型個人電腦即可，到現在除了桌上型還有Tablet、smart phone，雖然隨著經驗的累積，可以不斷的衍伸各種製作方式，但...，新的裝置不斷的出，每次Size都不一樣，有的還越來越長...。</p>


<h3>瀏覽器的多樣化</h3>

<p>早期的瀏覽器多以IE為主，直到Mozilla 維持網路自由選擇、確保網路科技不斷創新的理念下，創造了<a href="http://mozilla.com.tw/firefox/new/" target="_blank">Firefox瀏覽器</a>，自此瀏覽器進入了戰國時代...，如下圖。</p>
<img src="https://img.casper.tw/images/2013-09-16_213206.jpg" alt="">
<p><em>圖片來源 : <a href="http://evolutionofweb.appspot.com/?hl=zh" target="_blank">http://evolutionofweb.appspot.com/?hl=zh</a></em></p>

<p>瀏覽器的增加，對使用者來說，有了更多的選擇，但對工程師來說，卻有了大問題...。目前主流的瀏覽器有Google的Chrome、Apple的Safari、Mozilla的Firefox、微軟的IE，以上都有著不同的瀏覽器核心(<a href="http://zh.wikipedia.org/wiki/%E6%8E%92%E7%89%88%E5%BC%95%E6%93%8E" target="_blank">參考</a>)，而同樣的CSS語法在不同的核心下，所渲染出來的畫面不同。如下圖，每位美女的需求喜好不同，如果要達到每位美女的需求，勢必要一位一位地去了解，才能獲得他們的芳心。</p>
<img src="https://img.casper.tw/images/20130917browser.jpg" alt="">
<p><em>圖片來源：<a href="http://pashutaphotography.blogspot.tw/2013/08/what-if-girls-were-internet-browsers.html" target="_blank">http://pashutaphotography.blogspot.tw/2013/08/what-if-girls-were-internet-browsers.html</a></em></p>


<h3>工具的改變</h3>
<img src="https://img.casper.tw/images/20130917fireapp.jpg" alt="">
<p><em>圖片來源：<a href="http://fireapp.handlino.com" target="_blank">http://fireapp.handlino.com</a></em></p>
<p>新的工具出現，大大的縮短工作的時程，有效的增加工作效率，這邊以Fire.app為例(<a href="http://fireapp.handlino.com" target="_blank">連結</a>)，它包含了Sass、Compass、livereload等CSS工具。</p>
<p>Sass是屬於CSS高階語法，包含了變數、運算、function等等，就像是網路遊戲中玩家從1級升級到了60級的改變。但老玩家應該都清楚，只有高的等級是不夠的，更重要的是裝備，而Compass就是Sass的傳奇裝備，這兩個工具在後面的章節會有獨立的介紹。</p>
<p>livereload是可以自動重新整理瀏覽器頁面，減少F5的磨損(<a href="http://livereload.com/" target="_blank">參考</a>)。透過以上的工具，可以有效的工作效率外，也可以有效率的研究新效果，並且結交新朋友(疑!?不過這也是實話...)。</p>

<h3>新增的功能</h3>
<div class="d0917 demo">
	<div class="boxShadow"></div>
</div>
<p>過去的網頁，主要是在表格內製作，所以內容很多會局限在垂直與水平的格線內，到了CSS3已經可以突破在垂直與水平的空間內，並且新增許多如圓角、變形、漸層、透明...等許多的效果，而我們將會透過這些新的效果來完成更豐富的作品。</p>

<h3>功能的強化</h3>
<div class="d0917 demo">
	<div class="webfont">This is The Girl Next Door.</div>
</div>
<p>CSS是透過「選擇器」（selector）、「屬性」（property）和「值」（value）組成，而CSS3不僅保留之前的語法，並且新增更多。如以上範例，<code>font-family</code>不僅可以定義字型，還可以透過<code>font-face</code>來自定義字型，讓支援CSS3的瀏覽器都能夠統一字型，達到設計的統整性。</p>

<h3>運動的物件 及 3D</h3>
<div class="demo d0917" data-demo="hover me!">
	<div class="transition timing1"></div>
</div>


<div class="demo d0917" data-demo="hover me!">
	<div class="rotate">
	<div class="container">
		<div class="cube">
			<div class="front"></div>
			<div class="back"></div>
			<div class="right"></div>
			<div class="left"></div>
			<div class="top"></div>
			<div class="bottom"></div>
		</div>
	</div>
	</div>
</div>
<p><em>參考：<a href="http://desandro.github.io/3dtransforms/examples/cube-01-steps.html" target="_blank">http://desandro.github.io/3dtransforms/examples/cube-01-steps.html</a></em></p>
<p>在Flash流行的年代，運動的物件多會靠flash去執行，現在已經不需要依靠flash就可以達到許多相同的效果，如以上的範例，主要透過<code>transition</code>及<code>transform</code>完成。
</p>
<p>而以上的效果，在剩下的28篇文章會有更詳細的介紹，讓網頁一起動起來吧~。</p>
