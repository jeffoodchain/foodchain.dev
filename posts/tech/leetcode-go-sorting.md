---
title: Sorting methods in Golang
date: 2026-12-08
category: tech
lang: en
---

![colouring pencils arranged in a circle by colour](img/go-sorting-cover.jpg "Photo by MichaelMaggs, CC BY-SA 3.0, via Wikimedia Commons")

I’ve been working on Leetcode problems recently, and I use Golang as my main language to work on them.

This is a leetcode/basic/language series, and I will be sharing what I’ve learned during this journey. And yes, I am still using an ancient way to understand the language by [==Googling, Searching on StackOverflow, and Testing on my terminal==](../life/ten-thousand-iterations.html).

(I don’t really like to categorise them as “Leetcode problems” but whatever).

## Sorting array

It’s easy to sort a slice in Go.

```go
a := []int{10, 2, 23, 44}
slices.Sort(a)
fmt.Println(a) // [2 10 23 44]
```

## Sorting in a reverse way

Reversing is simple: just use `slices.Reverse` (since go1.21), like `reversed(list)` in Python.

```go
a := []int{10, 2, 23, 44}
slices.Sort(a)
slices.Reverse(a)
fmt.Println(a) // [44 23 10 2]
```

But there’s another way to do so: sort it in reverse order directly with a comparison function.

```go
a := []int{10, 2, 23, 44}
slices.SortFunc(a, func(a, b int) int {
	return cmp.Compare(b, a)
})
fmt.Println(a) // [44 23 10 2]
```

When you ask AI, you might get an older version (before [go1.21](https://go.dev/doc/go1.21#slices)) using `sort`, the newest method is using `slices.Sort...` functions.

## Sorting self-defined structure

But when it comes to different types, sorting could be kind of tricky.

```go
type Item struct {
	Name string
	Score int
}
```

You can’t just do

```go
items := []Item{{"Car", 100}, {"Dog", 20}, {"Cat", 15}}
slices.Sort(items)
// this is what you will meet:
// Item does not satisfy cmp.Ordered 
// (Item missing in ~int | ~int8 | ~int16 | ~int32 | 
// ~int64 | ~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 | 
// ~uintptr | ~float32 | ~float64 | ~string
```

In other words, you should implement the comparison function first, otherwise, `slices.Sort()` doesn’t know if ItemA is bigger than ItemB or not.
Instead, you have to provide a comparison function:

```go
items := []Item{{"Car", 100}, {"Dog", 20}, {"Cat", 15}}
slices.SortFunc(items, func(item1, item2 Item) int {
	return cmp.Compare(item1.Score, item2.Score)
}) // [{Cat 15} {Dog 20} {Car 100}]
```

It’s also ok to do Alphabetic order with string’s compare

```go
items := []Item{{"Car", 100}, {"Dog", 20}, {"Cat", 15}}
slices.SortFunc(items, func(item1, item2 Item) int {
	return cmp.Compare(item1.Name, item2.Name)
}) // [{Car 100} {Cat 15} {Dog 20}]
```

So, what if you want to have some customised order?
For example, first ordered by the scores, if the scores are the same, then use their name to order:
(I add `{"Doctor", 100}` in the items)

```go
items := []Item{{"Car", 100}, {"Dog", 20}, {"Cat", 15}, {"Doctor", 100}}
slices.SortFunc(items, func(item1, item2 Item) int {
	// Compare returns: 
	// 1  when left > right
	// 0  when left == right
	// -1 when left < right
	c := cmp.Compare(item1.Score, item2.Score)
	if c != 0 {
		return c	
	} else {
		return cmp.Compare(item1.Name, item2.Name)
	}
}) // [{Cat 15} {Dog 20} {Car 100} {Doctor 100}]
```

## Map could be iterated in order as well

FYI, maps could be iterated by their keys with this

```go
for k, v := range m {
	// k is the key
	// v is the value
}
```

However, the keys would not display in order, and the output could be random.
for example,

```go
m := map[string]string{}
m["M"] = "m"
m["P"] = "p"
m["C"] = "c"
for range 10 {
	for k := range m {
		fmt.Print(k)
	}
	fmt.Println()
}
```

You could get this

```text
CMP
MPC
MPC
MPC
MPC
MPC
MPC
MPC
MPC
PCM
```

To make the keys output in order, you could use `slices.Sort` as well. But you have to get the keys first.

```go
m := map[string]string{}
m["M"] = "m"
m["P"] = "p"
m["C"] = "c"
keys := maps.Keys(m) // an iterator over the keys (Go 1.23+)
for _, k := range slices.Sorted(keys) {
	fmt.Print(k)
}
```

Something worth noting here:

- `slices.Sort` sorts the input slice in place
- `slices.Sorted` returns a new sorted slice
