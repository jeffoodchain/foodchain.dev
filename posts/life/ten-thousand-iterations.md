---
title: 一萬次迭代
date: 2026-12-08
description: It’s not 10000 hours, it’s 10000 iterations.
---

![grayscale photo of a spiral staircase](img/iteration-zh-cover.jpg "Photo by Bobbi Wu on Unsplash")

最近對 Naval 在 2022 年發的一則 tweet 蠻有共鳴的。

> It’s not 10,000 hours, it’s 10,000 iterations.
>
> -- [Naval, 2022/11/22](https://x.com/naval/status/1594923336043069441)

之前有人說過，你想要專精某一項技術或是技能，[你必須透過練習一萬個小時才能在這個領域做到頂尖](https://www.10000hours.com/)。

> [!note]
> [這篇](https://www.businessweekly.com.tw/careers/blog/21712)也寫到一萬小時的練習，若方向錯誤也是枉然。

但 Naval 說你**光是練習一萬個小時其實還不夠，你需要的是一萬次的迭代（Iteration）**。

---

## Leetcode 帶給我的體悟

我最近因為面試需求需要練習 LeetCode。但從前對我來說 LeetCode 就是個非常遙不可及的東西，我很不願意去學資料結構與演算法，也不願刷題。這大概也是我還在找工作的原因吧。

**但為什麼我會這麼討厭它？**

一個主要原因是：我可能對一些語言的語法並沒有很熟悉，像是我現在在學習的 Golang，它有很多跟 Python 或是 TypeScript 不同的地方，再加上刷題跟日常開發本就沒什麼交集。

當題目不會寫，跑去看解答時，卻發現別人貼的解答也看不懂時，便會自然地陷入低谷並感到絕望，感受到絕望後又更沒動力去做這件事了。

這次刷題時我發現，有時候你先把這些語法學會了，從基礎的開始，後面會越來越順利。

假設你一開始只會比如說排序一個整數 slice：

```go
arr := []int{1, 3, 2}
slices.Sort(arr)
```

但當後面你遇到比較自訂的 structure 的時候，你可能就不知道這個 `slices.Sort` 要怎麼用了。

```go
type Item struct {
  Name string
  Score int
}
```

這個時候你就去查要怎麼做，**不要強迫自己第一次就把程式寫好**。你不知道怎麼寫的時候，先去網路上查查看，不看 AI 的解答會更好。

> [!note]
> 在所有事情上也時時提醒自己，不要想一開始就做到完美。

我認為這個在學習階段 AI 並不是一個好的工具，因為它很常直接將答案告訴你，大腦在學習的過程需要一點時間將點與點之間連結，如果讓 AI 直接代替你做reasoning，也就變相地失去了自己的選擇與判斷能力。

```go
func SortItems(items []Item) []Item {
  // ???
}
```

可以思考一下當遇到不會的東西時，去 Google 時，腦袋會經過哪些步驟：

1. 遇到不會的語法
2. 思考怎麼下關鍵字
   1. 第一次找：*Sort Array with different structure* 結果出來第一則是這篇 [How to sort separate arrays together similar to sorting a table by one column](https://stackoverflow.com/questions/43626245/how-to-sort-separate-arrays-together-similar-to-sorting-a-table-by-one-column)，這明顯就不是你想要的
   2. 於是你換了關鍵字：Sorting Self defined Structure Array in Golang。結果出現了 [Sort a custom struct array in golang](https://stackoverflow.com/questions/76692739/sort-a-custom-struct-array-in-golang)，並且你在下面看到正確的程式碼，雖然跟你的長得不一樣，但好像有個方向

      ```go
      sort.Slice(response.LevelDistribution, func(i, j int) bool {
          a := response.LevelDistribution[i]
          b := response.LevelDistribution[j]
          return a.TicketVolume > b.TicketVolume
      })
      ```
3. 看看 `func` 的 input/output 是什麼。
4. 最後經過幾次的試錯，你寫出：

   ```go
   sort.Slice(items, func(i, j int) bool {
     return items[i].Score > items[j].Score
   })
   ```
5. 你發現可以編譯，然後你開了一個新的 file 去測試他

   ```go
   func main() {
     var items = []Item{{"Jacky", 12}, {"Rose", 20}, {"Amy", 5}}
     sort.Slice(items, func(i, j int) bool {
       return items[i].Score > items[j].Score
     })
     fmt.Println(items)
   }
   // [{Rose 20} {Jacky 12} {Amy 5}]
   ```
6. 然後你思考這個怎麼從大到小..
7. 思考如何修改，結果發現是 `>` 要改成 `<`。
8. 你再去搜尋之後發現，其實 sort.Slice 是比較舊的寫法，現在多用

   ```go
   slices.SortFunc(items, func(a, b Item) int {
     return cmp.Compare(a.Score, b.Score)
   })
   ```

其實我在寫這段的過程中，也不停地在思考。雖然這只是一個很簡單的例子，但是我覺得，你可能只是學會了這個語法，其實背後隱含著的是一些概念如 `func(i, j int) bool` 其實是一個比較函式，而他的 return 值代表著他們的比較大小。我覺得這些都是在工程上不可避免的一些基礎。

---

## AI 時代，開發者需要的能力

連續創業家 Mitchell Hashimoto 曾創立 Hashicorp（產品為：[Terraform](https://developer.hashicorp.com/terraform) ，後被 IBM 收購），後面做了上萬開發者使用的開源 Terminal Emulator: [Ghostty](https://ghostty.org/)，現在再次共同創辦了 [Superlogical](https://www.superlogical.com/)，最近推出 Rex，一個 Agent native Multiplexer。他曾發過一篇文

<figure>
<a href="https://x.com/mitchellh/status/2100249348345057389" target="_blank" rel="noopener noreferrer"><img src="../img/hashimoto-whiteboard-defense.png" width="508" height="606" alt="Mitchell Hashimoto (@mitchellh) on X, Sep 16, 2026: The &quot;whiteboard defense:&quot; I should be able to pull you aside at any moment and ask you to explain any customer-facing system you've shipped. You should be able to clearly explain how it works and defend the decisions you made. This is my benchmark for responsible AI usage." loading="lazy" /></a>
<figcaption>Mitchell Hashimoto on X, 2026/9/16</figcaption>
</figure>

這是現在這個時代非常重要的一個技能。翻譯是：==「白板防禦」我應該能在任何時刻把你拉到一旁，要求解釋你交付的任何面向客戶的系統。你必須清楚說明它如何運作並捍衛你的決定，這是我對負責任地使用 AI 的基準。對於正式產品，不能交付自己無法高層次理解的東西。==

這句「==你必須清楚說明它如何運作，並且捍衛你的決定。==」雖然你只需要去理解 high level 的東西，但我認為你必須要有足夠的知識量，才能夠去做這樣的決定。

如 system design 裡面有一個常見的 component：cache。在做 system design 的時候，如果遇到延遲問題想將它加速時，很常就會想到用 cache。但使用 cache 也有代價的，容量有限、資料過期或不一致、cache 掛掉時如何處理。這些其實都需要你先理解 cache 是怎麼運作的，才可以去思考與發想。

這些知識要從哪裡來？我覺得還是迭代。cache 掛了怎麼辦、容量滿了要丟掉哪些資料，這些不是讀一篇文章就會懂，而是像前面排序的例子一樣：遇到問題 → 去搜尋、問人 → 嘗試 → 測試 → 又發現新問題。**每多迭代一次，你就可能會更有自信地去做未來的決定。**

---

## 開發經驗

以我自己開發的經驗，我在今年四月的時候做了一個記錄飲食的 app。一開始我用 Claude Code 去 vibe code，建立了一個前後端加上資料庫的簡單結構，UI 非常陽春，如下：

![](img/iteration-zh-1.png)

![](img/iteration-zh-2.png)

上個月我因為一些身體的原因需要減重，所以又重啟了這個原本沒有在用的 app，也趁機將它打磨得更好，更讓我自己想要去用：

![](img/iteration-zh-3.png)

在開發的過程中，我也想到如果可以讓大家也使用 MCP server 去串接到這個 app，感覺會是一個不錯的 feature。中間我也去看了 MCP 要怎麼設定，需要建立怎樣的後端接口，大家使用的效果是怎麼樣，我也實際接上 Claude Code 與 Grok bot 去做使用。

我更深刻地體會到迭代的重要性。<strong>雖然一開始這個產品並不好，但是隨著時間的推移，</strong>我發現我越來越有意願去用它。並在迭代的過程中，我也學到了一個好的產品需要什麼樣的條件，下次在設計的時候，可能就會先朝這個方向去出發，未來便會走更少的彎路。

先前我們在開發 [Spillit.club](https://spillit.club/) 時，也經過了很多版本，並根據使用者與朋友的建議，慢慢修改成更好的狀態。

![](img/iteration-zh-4.png)

## 結語

一個產品經過多次迭代之後，會被打磨的更好。這也是為什麼 user feedback 對於一個產品來說是一件非常重要的事情。人也是一樣的，我們可以把自己想像成一個產品，AI 可以給你評價，你自己也可以給自己評價。而當收到負面評價時，就透過某些方式去查、去理解、去修改、去測試，我相信最後便會得到一個更好的你。

為什麼說花一萬次或是一萬個小時不一定可以達到你想要的效果？我覺得原因在於迭代是去做無數次的修正。

這就像是你原本想要從 A 走到 B。

![](img/iteration-zh-5.png)

你正在走的過程中其實看不到方向，所以你一次只能走一步。但你可能在途中走歪了卻不自知。

![](img/iteration-zh-6.png)

而這個修正就是去將你的方向改正，讓你最後可以達到你想要的地方，即使它的路程並不是一個直線。

![](img/iteration-zh-7.png)

現在「迭代」大概就成為了我的人生哲學，現在的我有許多技能：如寫作、業務、溝通、程式，都還不完美（或甚至稱不上「好」），但我相信迭代到最後，一定會將這些技能打磨得非常厲害，而**現在經歷的一切都是過程**。
