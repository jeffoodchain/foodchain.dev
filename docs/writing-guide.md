---
title: Writing guide
---

這頁示範網站支援的寫作格式，不會出現在選單或文章列表，只在 `/guide.html`。

## 中文 / English

文章和筆記會自動分成「中文」和「English」：中文字比英文單字多就算中文。想自己指定的話，在 front matter 加一行：

```markdown
---
title: 我的文章
date: 2026-12-06
lang: zh        # 或 en
---
```

手機選單裡 Writing 下面的「中文」「English」、文章列表上方的 全部 / 中文 / English，都會用這個分類。中文文章的頁面會標成 `zh-Hant`，字距稍微放寬、左右對齊。

## 文章開頭和結尾

文章頁的開頭像報紙的一則新聞：分類是標題上方的紅色小字，front matter 的 `description` 會變成標題下的導言，再下面是夾在兩條細線中間的署名、日期和閱讀時間。第一個字是紅色的首字放大，`#` / `##` 標題會置中、兩邊加紅色破折號，文章最後自動加上（完）（英文是一個小紅方塊）。

## 斜體 + 螢光筆

（圖片也會自動變成貼了紙膠帶的相片，`---` 會變成 ＊ ＊ ＊ 分隔。）

用 `*斜體*` 會換成襯線斜體，並加上螢光筆底線：Memoization is one of the techniques to implement DP, *store the results and look them up instead of recalculating*.

只要螢光筆、不要斜體，用 `==文字==`：The key idea is ==do the work once==, then reuse it.

```markdown
*store the results and look them up*
==do the work once==
```

## 引言

一般的 `>` 引言會變成報紙的「拉引句」：置中、上下各一條線、紅色引號，引言裡的橫線會被遮住。最後一行用 `--` 開頭，就會變成下面的出處。

> In a world of scarcity, we treasure tools.
> In a world of abundance, we treasure taste.
>
> -- Anu Atluru, Taste is Eating Silicon Valley

```markdown
> In a world of scarcity, we treasure tools.
> In a world of abundance, we treasure taste.
>
> -- Anu Atluru, Taste is Eating Silicon Valley
```

## 旁註（comment）

在段落下面寫 `> [!note]`，這段註解會變成手寫的旁註：寬螢幕寫在那個段落右邊的空白處，窄螢幕是段落下方的一張小紙條。

The GPU hardware is split up into several SIMD groups. If the execution width is 32 and the maximum threads per threadgroup is 512, there are 16 of these SIMD groups, and each can run 32 threads at a time.

> [!note]
> I still need to check whether this holds on M-series chips.

Which group of 32 threads gets scheduled where is decided by the GPU, and as a developer you have no control over it.

```markdown
The GPU hardware is split up into several SIMD groups...

> [!note]
> I still need to check whether this holds on M-series chips.
```
