---
title: Sorting methods in Golang
date: 2026-12-08
category: tech
lang: en
---

I’ve been working on Leetcode problems recently, and I use Golang as my main language to work on them.

This is a leetcode/basic/language series, and I will sharing what I’ve learned during this journey. And yes, I am still using an ancient way to understand the language by [==Googling, Searching on StackOverflows, and Testing on my terminal==](../life/ten-thousand-iterations.html).

(I don’t really like to categorise them as “Leetcode problems” but whatever).

## Sorting array

It’s easy to sort a slice in Go.

```go
a := []int{10, 2, 23, 44}
slice.Sort(a)
fmt.Println(a) // [2,10,23,44]
```

## Sorting in a reverse way

Unlike Python, we can’t use do `reverse(list)` to get a reversed array in Golang.
We still need some builtin methods to help

```go
a := []int{10, 2, 23, 44}
slices.SortFun(a, func(a, b int) int {
	return cmp.Compare(b, a)
})
```

when you asked AI you might get an older version (before [go1.21.1](https://go.dev/doc/go1.21#slices)) using `sort`, the newest method is using `slices.Sort...` functions.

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

In another words, you should implement the comparison function first, otherwise, `slice.Sort()` doesn’t know if ItemA is bigger than ItemB or not.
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
	return cmp.Compare(item1.Score, item2.Score)
}) // [{Car 100} {Cat 15} {Dog 20}]
```

So, what if you want to have some customised order?
For example, first ordered by the scores, if the scores are same, then use their name to order:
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

## Map could be iterate in order as well

FYI, mappings could be iterated by its key with this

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

To make the keys output in order, you could use `slices.Sort` as well. But I have to convert your keys into a slice first.

```go
m := map[string]string{}
m["M"] = "m"
m["P"] = "p"
m["C"] = "c"
keys := maps.Keys(m) // key slice
for _, k := range slices.Sorted(keys) {
	fmt.Print(k)
}
```

Something worthy noted here:

- `slices.Sort` is a inline function to sort the input slice directly
- `slices.Sorted` returns a slice of sorted one
