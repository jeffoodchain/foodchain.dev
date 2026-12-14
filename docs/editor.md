# The editor (/editor/)

Write a post or a note in the browser, see it exactly as the site will show
it, and publish it. Run `pnpm dev` and open http://localhost:3000/editor/.

The editor is built only when `EDITOR=1` is set (`pnpm dev` sets it), so it is
never part of the public site on GitHub Pages.

Everything you publish is **public**: Publish commits the file to `main`, and
the push starts the normal deploy, so the page is live a minute or two later.

## First time: connect GitHub

1. Click **Connect GitHub**, then **Make a fine-grained token** (the link fills
   in the name and the 90-day expiry).
2. Repository access: **Only select repositories**, then **foodchain.dev**.
3. Permissions: **Contents: Read and write**. Nothing else.
4. Paste it into the editor. Tick **Remember on this device** to keep it after
   the tab closes; otherwise it is kept for this tab only.

The token never goes into the repository. The editor sends it only to
`api.github.com` (the page's Content-Security-Policy allows no other host for
requests and no scripts from other sites). **Forget token** removes it from the
browser; to cancel it everywhere, delete it on GitHub under Settings, Developer
settings, Fine-grained tokens.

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
- **Pictures**: paste, drop, or use **Image**. They are kept in the tab until
  you publish, then committed to `posts/img/` in the same commit.
- The draft is saved in the browser as you type, so a closed tab loses nothing
  (pictures not yet published are the exception).
- Keys: Ctrl/⌘+B bold, Ctrl/⌘+I italic, Ctrl/⌘+K link, Tab / Shift+Tab indent.

## Editing what is already published

**Open…** lists every post and note in the repository. Publishing again updates
the file. Changing a post's category or file name moves it (the old file is
deleted in the same commit, so its old URL stops working). If the file changed
on GitHub after you opened it, the editor says so before it publishes.

## How it is protected

The editor is not deployed: it exists only on your computer while `pnpm dev`
runs. Even if it were served somewhere, it holds no secret; without a token
that can push to this repository it can only show a preview. The preview
frame is sandboxed and runs no scripts, so HTML in a draft cannot read the
token.
