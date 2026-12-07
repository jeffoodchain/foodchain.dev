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

網站右上角的「中文／EN」按鈕會用這個分類：選 EN 只顯示英文文章，選中文只顯示中文文章（首頁、文章列表、分類頁、彙整都一樣；上一篇／下一篇也只會跳到同語言的文章）。中文文章的頁面會標成 `zh-Hant`，字距稍微放寬、左右對齊。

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

中文粗體的小陷阱：`**` 的結尾如果緊接在標點（，。）後面、後面又直接接中文字，就不會變粗體，會原樣印出星號，例如 `**隨著時間的推移，**我發現`。這時改用 `<strong>隨著時間的推移，</strong>我發現`，或把標點移到 `**` 外面。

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

## 提及文章和連結卡片

跟 Notion 一樣：在句子裡寫 `@` 加上文章的檔名，就會變成那篇文章的標題，滑鼠移上去會跳出預覽，例如 @iteration。分類不同但檔名一樣時，寫 `@life/iteration`。直接貼自己文章的網址也可以：https://foodchain.dev/posts/life/after-ethcc.html

連結**單獨一行**的話會變成卡片。自己的文章會顯示分類、標題、摘要和日期：

https://foodchain.dev/posts/tech/dynamic_programming_memo.html

其他網站會在網站更新時抓那個網頁的標題、說明、圖片和小圖示：

https://github.com/jeffoodchain/foodchain.dev

```markdown
之前寫過 @iteration，這次想補充一點。

https://foodchain.dev/posts/tech/dynamic_programming_memo.html

https://github.com/jeffoodchain/foodchain.dev
```

- 句子裡貼的其他網站網址，會變成「小圖示 + 網頁標題」。
- 用 `[文字](網址)` 寫的連結維持一般的連結，不會變卡片。
- 筆記裡提到或貼了卡片的文章，那篇文章底下的「Notes that link here」也會列出這則筆記。
- 抓不到預覽的網站（例如 X）會顯示網域和網址的簡單卡片。

## 數學公式（LaTeX）

文章和筆記都可以直接寫 LaTeX，網站在建置時就用 KaTeX 排好，讀者不用等它載入。

行內公式用一個 `$` 包起來：格點 $\mathcal{L}(B) = \{ B\mathbf{z} : \mathbf{z} \in \mathbb{Z}^n \}$ 是基底 $B$ 所有整數組合的集合，其中 $\lambda_1(\mathcal{L})$ 是最短的非零向量長度。

獨立一行的公式用 `$$` 上下包起來，會置中，底下的橫線會被遮住：

$$
\mathcal{L}(\mathbf{b}_1, \dots, \mathbf{b}_n) = \left\{ \sum_{i=1}^{n} z_i \mathbf{b}_i \;\middle|\; z_i \in \mathbb{Z} \right\}
$$

矩陣、分段函數、對齊、編號都可以：

$$
B = \begin{pmatrix} 2 & 1 \\ 1 & 3 \end{pmatrix}, \qquad
F(n) = \begin{cases} n & n \le 1 \\ F(n-1) + F(n-2) & n > 1 \end{cases}
$$

$$
\begin{aligned}
\mathbf{b}_1^* &= \mathbf{b}_1 \\
\mathbf{b}_i^* &= \mathbf{b}_i - \sum_{j<i} \mu_{ij}\, \mathbf{b}_j^*, \quad \mu_{ij} = \frac{\langle \mathbf{b}_i, \mathbf{b}_j^* \rangle}{\langle \mathbf{b}_j^*, \mathbf{b}_j^* \rangle}
\end{aligned} \tag{1}
$$

```markdown
行內：$\lambda_1(\mathcal{L})$

$$
\mathcal{L}(B) = \{ B\mathbf{z} : \mathbf{z} \in \mathbb{Z}^n \}
$$

$$
\begin{aligned}
a &= b + c \\
d &= e
\end{aligned} \tag{1}
$$
```

幾個小提醒：

- `$$` 要單獨一行，上下各空一行。
- 公式太寬時（手機上常見）可以左右滑動，不會撐破版面。
- 打錯的地方會顯示成紅色的原始碼，不會讓整個網站建置失敗；發文前看一下預覽就好。
- 要寫真正的錢字號，用 `\$`。
- 可以用的指令看 KaTeX 的列表：https://katex.org/docs/supported.html
