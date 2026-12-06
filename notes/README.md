# Notes

Short notes for the Notes page: grouped by day, newest first, each with its
time and its own comment thread. Each note is one Markdown file in this
folder. The build skips this README.

Quickest way to add one:

```
pnpm note "Spent the afternoon reading the lodestar-z fork choice code."
```

Link one of your posts as a card under the note (the post then lists the
note under "Notes that link here"):

```
pnpm note "Rewrote the memo example with a decorator." --post tech/dynamic_programming_memo
```

Or create the file by hand, e.g. `notes/2026-12-06-1430.md`:

```markdown
---
date: 2026-12-06T14:30:00+08:00
post: tech/dynamic_programming_memo   # optional
---

Note text. Markdown works: *serif italic highlight*, ==highlight==, links,
images (`![](img/fib_1.png)` uses posts/img), and `> [!note]` margin notes.
```
