---
title: Writing guide
---

這頁示範網站支援的寫作格式，不會出現在選單或文章列表，只在 `/guide.html`。

## 斜體 + 螢光筆

用 `*斜體*` 會換成襯線斜體，並加上螢光筆底線：Memoization is one of the techniques to implement DP, *store the results and look them up instead of recalculating*.

只要螢光筆、不要斜體，用 `==文字==`：The key idea is ==do the work once==, then reuse it.

```markdown
*store the results and look them up*
==do the work once==
```

## 引言

一般的 `>` 引言會變成大字襯線斜體。最後一行用 `--` 開頭，就會變成右下角的出處。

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

在段落下面寫 `> [!note]`，這段註解在寬螢幕會出現在右邊的空白處，對齊那個段落；在手機上會縮排顯示在段落下方。

The GPU hardware is split up into several SIMD groups. If the execution width is 32 and the maximum threads per threadgroup is 512, there are 16 of these SIMD groups, and each can run 32 threads at a time.

> [!note]
> I still need to check whether this holds on M-series chips.

Which group of 32 threads gets scheduled where is decided by the GPU, and as a developer you have no control over it.

```markdown
The GPU hardware is split up into several SIMD groups...

> [!note]
> I still need to check whether this holds on M-series chips.
```
