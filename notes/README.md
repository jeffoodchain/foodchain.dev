# Notes

Short notes for the Notes page: grouped by day, newest first, each with its
time and its own comment thread. Each note is one Markdown file in this
folder. The build skips this README.

## From your phone

Open an issue with the **Note** template (in the GitHub app or on
github.com). A workflow turns it into a note file, rebuilds the site and
closes the issue with a link to the note, usually within two minutes.

- Bookmark or add to your home screen:
  https://github.com/jeffoodchain/foodchain.dev/issues/new?template=note.yml
- "Linked post" takes `life/iteration` or the post's link
  (`https://foodchain.dev/posts/life/iteration.html`).
- A plain issue titled `note` (or `note: ...`) works too: the body is the
  note, or the rest of the title if the body is empty.
- Only issues opened by the repository owner become notes.
- Mention a post with `@slug` (e.g. `@iteration`), or paste a link on its
  own line to get a preview card (see the writing guide).
- The note's time is when the issue was opened (Taipei time).

## From your computer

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
