# Notes

Short notes for the Notes page: a logbook grouped by day, with the time of
each note in the margin and its own comment thread. Each note is one
Markdown file in this folder. Notes are sorted into 中文 / English
automatically; add `lang: zh` or `lang: en` to the front matter to choose.
The build skips this README.

Quickest way to add one:

```
pnpm note "Spent the afternoon reading the lodestar-z fork choice code."
```

Give it a tag (Thoughts, Building, Reading, Found or Random get their own
colours; set the list in `NOTE_TAGS` in `build.js`):

```
pnpm note "Finally read the Lean 4 tactic docs." --tag Reading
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
tag: Thoughts                         # optional
post: tech/dynamic_programming_memo   # optional
lang: en                              # optional, detected otherwise
---

Note text. Markdown works: *serif italic highlight*, ==highlight==, links,
images (`![](img/fib_1.png)` uses posts/img), and `> [!note]` margin notes.
```
