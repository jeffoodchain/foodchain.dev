# The editor (/editor/)

Write a post or a note in the browser, see it exactly as the site will show
it, keep drafts, and publish. Everything runs on your own computer:

```sh
pnpm dev
# then open http://localhost:3000/editor/
```

The editor is built only when `EDITOR=1` is set (`pnpm dev` sets it), so it is
never part of the public site on GitHub Pages. It needs no GitHub token and no
login: it reads and writes files in this folder through the dev server
(`scripts/editor-api.js`), and publishing uses the `git` you already have.

## Drafts (private)

- A draft is saved to `drafts/<id>.json` as you type, and with **Save draft**
  (Ctrl/⌘+S). Pictures you paste go to `drafts/img/`.
- `drafts/` is in `.gitignore`, so drafts are never committed or pushed. They
  stay on this computer only.
- **Open…** lists your drafts first, then every post and note.
- **New** starts a blank page; what you were writing stays in Drafts.
- **Delete draft** removes the draft file. The published post is not touched.
- Reopening the editor brings back the draft you were on.

## Writing

- **Post / Note** at the top picks what you write.
  - A post becomes `posts/<category>/<file name>.md` with `title`, `date`,
    `category`, and optional `lang` and `description` front matter. The file
    name comes from the title; Chinese titles need one typed in (English
    letters, numbers, `-`, `_`).
  - A note becomes `notes/YYYY-MM-DD-HHMM.md` at the time you publish (Taipei
    time), like `pnpm note`. **Linked post** is the optional `post:` line.
- The right side is a real page of the site rendered with the same code as the
  build (`lib/render.js`): code highlighting, KaTeX math, `==highlights==`,
  margin notes, quotes, `@mentions` and link cards all look as they will.
  Mermaid diagrams show as their source in the preview only.
- Pictures: paste, drop, or use **Image**. Write them as `img/<name>`; they
  move from `drafts/img/` to `posts/img/` when you publish.
- Keys: Ctrl/⌘+S save, Ctrl/⌘+B bold, Ctrl/⌘+I italic, Ctrl/⌘+K link,
  Tab / Shift+Tab indent.

## Editing what is already published

**Open…** → a post or note opens it from `posts/` or `notes/`. As soon as you
change something it becomes a draft, so you can stop and come back later.
Front matter the editor has no field for (for example a note's `type` and
`tags`) is kept as it is. Changing a post's category or file name moves it:
the old file is removed when you publish, and its old URL stops working.

## Publish (public)

**Publish** shows the files it will write, then:

1. Writes the `.md` file into `posts/` or `notes/`, and copies its new pictures
   into `posts/img/`.
2. With **Commit and push** ticked (the default): commits **only those files**
   (anything else you have staged or changed is left alone) and runs
   `git push origin main`. The deploy starts, and the page is **public** on
   foodchain.dev a minute or two later.

Untick **Commit and push** to only write the file. It is then just a changed
file in your working copy, not public, until you commit and push it yourself.

Commit and push works only when git is on `main`. On another branch the editor
only writes the file. If the push fails (for example GitHub has newer commits),
the file is still written and committed; run `git pull --rebase && git push`.

## How it is protected

- Not deployed: it exists only while `pnpm dev` runs on your computer.
- The file API (`/__editor/…`) answers only requests from this computer to
  `localhost`, and every change must carry an `X-Editor` header that other
  web pages cannot send. So another site open in your browser cannot read or
  write your files.
- It can only write `posts/**.md`, `notes/*.md` and pictures, and only delete
  a post it is moving.
- The preview frame is sandboxed and runs no scripts, so HTML in a draft runs
  nothing.
