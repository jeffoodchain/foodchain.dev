import fs from "fs";
import path from "path";
import fm from "front-matter";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import katex from "@traptitech/markdown-it-katex";
import mark from "markdown-it-mark";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const POSTS_DIR = "posts";
const DIST_DIR = "dist";
const TEMPLATE_DIR = "templates";
const SITE_NAME = "foodchain";
const SITE_URL = "https://foodchain.dev";
const SITE_DESCRIPTION =
  "Jeff Chung's personal blog: notes about tech, thoughts about life, and what I love.";

// PR wall: public pull requests authored by this GitHub user.
const GITHUB_USER = "jeffoodchain";
const PR_SNAPSHOT = "prs.json"; // committed fallback, refreshed with `pnpm prs`
const PR_CACHE = ".cache/prs.json"; // local cache so `pnpm dev` doesn't hit the API on every save
const PR_CACHE_TTL_MS = 30 * 60 * 1000;
// Notes: short Substack-style posts, one Markdown file each in notes/.
const NOTES_DIR = "notes";
// Tags for notes, in colour order. `tag:` in a note's front matter picks one;
// any other tag works too and gets the last colour.
const NOTE_TAGS = ["Thoughts", "Building", "Reading", "Found", "Random"];

// Comments and reactions via giscus (GitHub Discussions). Comments stay off
// until categoryId is filled in; see docs/comments.md. Threads are keyed by
// "posts/<topic>/<slug>" and "notes/<slug>", so they survive URL changes.
const COMMENTS = {
  repo: "jeffoodchain/foodchain.dev",
  repoId: "R_kgDOQ1iKFw",
  category: "Announcements",
  categoryId: "",
};

// Only merged PRs to these organizations are shown, in this order.
const PR_WALL_ORGS = [
  { owner: "flyteorg", name: "Flyte" },
  { owner: "ChainSafe", name: "ChainSafe" },
  { owner: "apache", name: "Apache" },
];

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------
const md = new MarkdownIt({ html: true, linkify: true }).use(katex).use(mark);
const { escapeHtml } = md.utils;

function slugifyHeading(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/<[^>]*>/g, "")
    .replace(/&/g, "-and-")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

// Headings get a stable id so they can be linked to.
md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const inline = tokens[idx + 1];
  const text = inline && inline.type === "inline" ? inline.content : "";
  let slug = slugifyHeading(text) || "section";

  env.slugs = env.slugs || {};
  if (env.slugs[slug]) {
    env.slugs[slug] += 1;
    slug = `${slug}-${env.slugs[slug]}`;
  } else {
    env.slugs[slug] = 1;
  }

  token.attrSet("id", slug);
  return self.renderToken(tokens, idx, options);
};

// Fenced code: highlight.js on the server; mermaid blocks render in the browser.
md.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx];
  const info = token.info ? token.info.trim() : "";
  const lang = info.split(/\s+/)[0] || "";
  const code = token.content;

  if (lang === "mermaid") {
    return `<pre class="mermaid">${escapeHtml(code)}</pre>\n`;
  }

  let highlighted = "";
  if (lang && hljs.getLanguage(lang)) {
    try {
      highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    } catch (_) {
      highlighted = "";
    }
  }
  if (!highlighted) highlighted = escapeHtml(code);

  const langClass = lang ? ` language-${escapeHtml(lang)}` : "";
  const dataLang = lang ? ` data-language="${escapeHtml(lang)}"` : "";
  return `<pre${dataLang}><code class="hljs${langClass}">${highlighted}</code></pre>\n`;
};

// Images: resolve relative `img/...` paths (posts live in dist/posts/<category>/)
// and render as a figure with an optional caption taken from the title.
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  let src = token.attrGet("src") || "";
  if (src.startsWith("img/")) src = `../${src}`;

  const alt = self.renderInlineAsText(token.children || [], options, env);
  const title = token.attrGet("title") || "";

  return (
    `<figure>` +
    `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" />` +
    (title ? `<figcaption>${escapeHtml(title)}</figcaption>` : "") +
    `</figure>`
  );
};

// Tables: wrap for horizontal scrolling on small screens.
md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
md.renderer.rules.table_close = () => "</table></div>\n";

// External links open in a new tab.
const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet("href") || "";
  if (/^https?:\/\//.test(href)) {
    tokens[idx].attrSet("target", "_blank");
    tokens[idx].attrSet("rel", "noopener noreferrer");
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

function renderMarkdown(body) {
  let html = md.render(body, {});
  // A figure inside a paragraph is invalid HTML; lift it out.
  html = html.replace(/<p>\s*(<figure[\s\S]*?<\/figure>)\s*<\/p>/g, "$1");

  // Margin notes:  > [!note] text   (or [!comment]) right after a paragraph.
  // The paragraph and its note are wrapped so the note can sit beside the
  // paragraph on wide screens and below it on narrow ones.
  html = html.replace(
    /<blockquote>\s*<p>\[!(?:note|comment)\]\s*([\s\S]*?)<\/blockquote>/gi,
    (_, inner) => `<aside class="margin-note"><p>${inner.trim()}</aside>`
  );
  html = html.replace(/(<p>(?:(?!<p>)[\s\S])*?<\/p>)\s*(<aside class="margin-note">[\s\S]*?<\/aside>)/g, '<div class="noted">$1\n$2</div>');

  // Quote attribution: the quote's last line starts with "--" or "—",
  // either as its own paragraph or as the last line of the last one.
  html = html.replace(/<blockquote>\n?([\s\S]*?)<\/blockquote>/g, (whole, inner) => {
    let m = inner.match(/^([\s\S]*)<p>\s*(?:--|—|―)\s*([\s\S]*?)<\/p>\s*$/);
    if (m && m[1].trim()) return `<blockquote>\n${m[1].trim()}\n<footer>${m[2].trim()}</footer>\n</blockquote>`;
    m = inner.match(/^([\s\S]*)\n\s*(?:--|—|―)\s*([^\n]*?)<\/p>\s*$/);
    if (m) return `<blockquote>\n${m[1]}</p>\n<footer>${m[2].trim()}</footer>\n</blockquote>`;
    return whole;
  });
  return html;
}

function readingMinutes(html) {
  const text = html.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ");
  const words = (text.match(/[A-Za-z0-9\u00C0-\u024F']+/g) || []).length;
  const cjk = (text.match(/[\u3400-\u9FFF]/g) || []).length;
  return Math.max(1, Math.round(words / 230 + cjk / 500));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isValidDate(d) {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

function pad(n) {
  return String(n).padStart(2, "0");
}

// "April 16, 2026" (home)
function formatLong(date) {
  if (!isValidDate(date)) return "Undated";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function isoDate(date) {
  return isValidDate(date) ? date.toISOString().slice(0, 10) : "";
}

function slugify(filename) {
  return filename.replace(/\.md$/, "");
}

function excerpt(html, max = 160) {
  const text = html
    .replace(/<pre[\s\S]*?<\/pre>/g, " ")
    .replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

// Template substitution that does not interpret `$` sequences in values.
function fill(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
  );
}

// ---------------------------------------------------------------------------
// Page shell
// ---------------------------------------------------------------------------
const NAV = [
  [
    { key: "blog", label: "Writing", href: "blog.html" },
    { key: "notes", label: "Notes", href: "notes.html" },
  ],
  [
    { key: "prs", label: "PR Wall", href: "pr-wall.html" },
    { key: "archive", label: "Archive", href: "archive.html" },
    { key: "about", label: "About", href: "about.html" },
    { key: "favourites", label: "Favourites", href: "favourites.html" },
  ],
];

const NAV_COUNTS = {};

function navHtml(active, base) {
  return NAV.map(
    (group) =>
      `<ul>${group
        .map(
          (i) =>
            `<li><a href="${base}/${i.href}"${i.key === active ? ' class="active" aria-current="page"' : ""}><span>${i.label}</span>${NAV_COUNTS[i.key] ? `<small>${NAV_COUNTS[i.key]}</small>` : ""}</a></li>`
        )
        .join("")}</ul>`
  ).join("\n          ");
}

// layout "list": sidebar + list pane + reading pane; "single": sidebar + one card.
// primary: which pane a phone shows ("list" or "detail").
function renderPage({ title, description, content, base, list = "", primary = "detail", ogType = "website", nav = "", path = "", back = "", barTitle = "" }) {
  return fill(baseTemplate, {
    title: escapeHtml(title),
    description: escapeHtml(description || SITE_DESCRIPTION),
    ogType,
    content,
    base,
    canonical: `${SITE_URL}/${path}`,
    layout: list ? "list" : "single",
    primary,
    list: list ? `<section id="list" aria-label="Posts">\n        ${list}\n      </section>` : "",
    nav: navHtml(nav, base),
    back: back ? `<a class="bar-back" href="${base}/${back}" aria-label="Back to the list">&lsaquo;</a>` : "",
    barTitle: escapeHtml(barTitle || "foodchain.dev"),
    year: String(new Date().getUTCFullYear()),
  });
}

function writePage(relPath, opts) {
  const full = path.join(DIST_DIR, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, renderPage({ ...opts, path: relPath }));
  console.log(`Built: ${relPath}`);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

// A sheet of ruled paper: optional meta line, title over a double rule, body.
function sheet({ meta = "", title, body, after = "", cls = "", toc = "" }) {
  return `<article class="sheet ${cls}">
          <header class="sheet-head">
            ${meta ? `<p class="sheet-meta">${meta}</p>` : ""}
            <h1 class="sheet-title">${title}</h1>
          </header>
          ${toc}
          <div class="letter-body">
            ${body}
          </div>
          ${after}
        </article>`;
}

// "Contents" for posts with three or more section headings
function tocBlock(html) {
  const heads = [...html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)].map((m) => ({
    level: Number(m[1]),
    id: m[2],
    text: m[3].replace(/<[^>]+>/g, "").trim(),
  }));
  if (heads.length < 3) return "";
  return `<details class="toc">
            <summary>Contents <span>${heads.length} sections</span></summary>
            <ol>
              ${heads.map((h) => `<li class="lv${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`).join("\n              ")}
            </ol>
          </details>`;
}

function postHref(post, base) {
  return `${base}/posts/${post.category}/${post.slug}.html`;
}

// 2026/04/16 (list pane)
function slashDate(date) {
  if (!isValidDate(date)) return "undated";
  return `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}`;
}

// The middle pane: title, count, topic chips, and every post.
function writingList(list, base, { activeKey = "", title = "Writing", chips = true } = {}) {
  const cats = [...new Set(list.map((p) => p.category))].sort();
  const chipHtml =
    chips && cats.length > 1
      ? `<div class="chips" data-filter-group="writing" role="toolbar" aria-label="Filter by topic">
          <button type="button" class="chip is-active" data-filter="" aria-pressed="true">All</button>
          ${cats.map((c) => `<button type="button" class="chip" data-filter="${escapeHtml(c)}" aria-pressed="false">${escapeHtml(c)}</button>`).join("\n          ")}
        </div>`
      : "";
  const byYear = new Map();
  for (const p of list) {
    const y = isValidDate(p.date) ? String(p.date.getUTCFullYear()) : "Undated";
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  const groups = [...byYear]
    .map(([y, ps]) => {
      const items = ps
        .map((p) => {
          const key = `${p.category}/${p.slug}`;
          const on = key === activeKey;
          const ym = isValidDate(p.date) ? `${p.date.getUTCFullYear()} · ${pad(p.date.getUTCMonth() + 1)}` : "undated";
          return `<li data-tag="${escapeHtml(p.category)}" data-title="${escapeHtml(p.title.toLowerCase())}"><a class="list-item${on ? " is-active" : ""}" href="${postHref(p, base)}"${on ? ' aria-current="page"' : ""}><span class="li-title">${escapeHtml(p.title)}</span><span class="li-meta"><time datetime="${isoDate(p.date)}">${ym}</time><span>${escapeHtml(p.category)}</span><span>${p.minutes} min</span></span></a></li>`;
        })
        .join("\n            ");
      return `<section class="year-group"><h3>${y}</h3><ul>
            ${items}
          </ul></section>`;
    })
    .join("\n          ");
  return `<div class="list-head">
          <div class="list-title-row"><h2>${escapeHtml(title)}</h2><span class="count">${list.length} ${list.length === 1 ? "post" : "posts"}</span></div>
          <label class="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" id="list-search" placeholder="Search ${escapeHtml(title.toLowerCase())}" autocomplete="off" aria-label="Search posts" />
            <kbd>/</kbd>
          </label>
          ${chipHtml}
        </div>
        <div class="list-groups" data-filter-target="writing">
          ${groups}
          <p class="list-empty" hidden>No posts match.</p>
        </div>`;
}

// ---------------------------------------------------------------------------
// Comments (giscus): config element on the page, thread hosts per post/note
// ---------------------------------------------------------------------------
function giscusConfig() {
  if (!COMMENTS.categoryId) return "";
  const a = (v) => escapeHtml(v);
  return `<div id="giscus-config" hidden data-repo="${a(COMMENTS.repo)}" data-repo-id="${a(COMMENTS.repoId)}" data-category="${a(COMMENTS.category)}" data-category-id="${a(COMMENTS.categoryId)}"></div>`;
}

function postComments(term) {
  if (!COMMENTS.categoryId) return "";
  return `<section class="comments" id="comments">
            <h2 class="after-heading">Comments</h2>
            <div class="giscus-host" data-term="${escapeHtml(term)}" data-autoload></div>
          </section>`;
}

function commentsDrawer(term, open) {
  if (!COMMENTS.categoryId) return "";
  return `<details class="comments-drawer" id="comments"${open ? " open" : ""}>
            <summary><span>Comments</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
            <div class="giscus-host" data-term="${escapeHtml(term)}"></div>
          </details>`;
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
function noteTime(date) {
  const d = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Taipei" });
  const t = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Taipei" });
  return `${d} ${t}`;
}

function noteHref(note, base) {
  return `${base}/notes/${note.slug}.html`;
}

function tagClass(tag) {
  const i = NOTE_TAGS.findIndex((t) => t.toLowerCase() === String(tag).toLowerCase());
  return `tag-${i < 0 ? 5 : Math.min(i, 4) + 1}`;
}

function noteCard(note, base, { open = false } = {}) {
  const href = noteHref(note, base);
  const quoted = note.quote
    ? `<a class="note-quote" href="${postHref(note.quote, base)}">
            <span class="q-label">From Writing</span>
            <span class="q-title">${escapeHtml(note.quote.title)}</span>
            <span class="q-excerpt">${escapeHtml(note.quote.description)}</span>
          </a>`
    : "";
  const body = note.html.replace(/src="\.\.\/img\//g, `src="${base}/posts/img/`);
  return `<article class="note-card ${note.tag ? tagClass(note.tag) : "tag-none"}" id="${escapeHtml(note.slug)}" data-tag="${escapeHtml(note.tag)}">
          <header class="note-meta">
            ${note.tag ? `<span class="note-tag">${escapeHtml(note.tag)}</span>` : ""}
            <a class="note-time" href="${href}"><time datetime="${note.date.toISOString()}">${noteTime(note.date)}</time></a>
          </header>
          <div class="note-body">
            ${body}
          </div>
          ${quoted}
          ${commentsDrawer(`notes/${note.slug}`, open)}
        </article>`;
}

function notesFeed(notes) {
  const items = notes
    .slice(0, 30)
    .map(
      (n) => `    <item>
      <title>${escapeHtml(n.plain.slice(0, 80))}</title>
      <link>${SITE_URL}/notes/${n.slug}.html</link>
      <guid>${SITE_URL}/notes/${n.slug}.html</guid>
      <pubDate>${n.date.toUTCString()}</pubDate>
      <description>${escapeHtml(n.html)}</description>
    </item>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${SITE_NAME} notes</title>
    <link>${SITE_URL}/notes.html</link>
    <description>Short notes from Jeff Chung</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
}

// ---------------------------------------------------------------------------
// PR wall
// ---------------------------------------------------------------------------
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

// Keep only the fields the wall needs, and drop anything that doesn't look
// like a real github.com pull request.
function normalizePr(item) {
  const repo = String(item.repository_url || item.repo || "").replace(/^https:\/\/api\.github\.com\/repos\//, "");
  const url = String(item.html_url || item.url || "");
  if (!REPO_RE.test(repo) || !url.startsWith(`https://github.com/${repo}/pull/`)) return null;
  const mergedAt = (item.pull_request && item.pull_request.merged_at) || item.merged_at || null;
  return {
    repo,
    number: Number(item.number),
    title: String(item.title || ""),
    url,
    state: mergedAt ? "merged" : item.state === "open" ? "open" : "closed",
    created_at: item.created_at,
    merged_at: mergedAt,
  };
}

async function fetchPrsFromGitHub() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": `${SITE_NAME}-build`,
  };
  // A token raises the rate limit; public search also works without one.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const q = encodeURIComponent(`author:${GITHUB_USER} type:pr is:public`);
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const url = `https://api.github.com/search/issues?q=${q}&sort=created&order=desc&per_page=100&page=${page}`;
    let res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (res.status === 401 && headers.Authorization) {
      // Bad or expired token: retry anonymously instead of failing.
      delete headers.Authorization;
      res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    }
    if (!res.ok) throw new Error(`GitHub search returned HTTP ${res.status}`);
    const data = await res.json();
    all.push(...(data.items || []));
    if (!data.items || data.items.length < 100 || all.length >= data.total_count) break;
  }
  return all.map(normalizePr).filter(Boolean);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return null;
  }
}

// Live data when possible; otherwise a fresh local cache; otherwise the
// committed snapshot. The build never fails because GitHub is unreachable.
async function loadPullRequests() {
  const cached = readJson(PR_CACHE);
  if (cached && Date.now() - cached.fetchedAt < PR_CACHE_TTL_MS && !process.argv.includes("--save-prs")) {
    return { prs: cached.prs, source: "cache" };
  }
  if (process.env.OFFLINE !== "1") {
    try {
      const prs = await fetchPrsFromGitHub();
      fs.mkdirSync(path.dirname(PR_CACHE), { recursive: true });
      fs.writeFileSync(PR_CACHE, JSON.stringify({ fetchedAt: Date.now(), prs }));
      if (process.argv.includes("--save-prs")) {
        fs.writeFileSync(PR_SNAPSHOT, JSON.stringify(prs, null, 2) + "\n");
        console.log(`Saved ${prs.length} pull requests to ${PR_SNAPSHOT}`);
      }
      return { prs, source: "GitHub" };
    } catch (err) {
      console.warn(`Warning: could not fetch pull requests (${err.message}); using fallback data`);
    }
  }
  if (cached) return { prs: cached.prs, source: "stale cache" };
  const snapshot = readJson(PR_SNAPSHOT);
  return { prs: (snapshot || []).map(normalizePr).filter(Boolean), source: PR_SNAPSHOT };
}

function prCard(pr) {
  const merged = new Date(pr.merged_at);
  const name = pr.repo.split("/")[1];
  return `<a class="pr-card" href="${escapeHtml(pr.url)}" target="_blank" rel="noopener noreferrer">
        <span class="pr-repo">${escapeHtml(name)} <span class="pr-num">#${pr.number}</span></span>
        <span class="pr-title">${escapeHtml(pr.title).replace(/`([^`]+)`/g, "<code>$1</code>")}</span>
        <time class="pr-merged" datetime="${isoDate(merged)}">Merged ${formatLong(merged)}</time>
      </a>`;
}

function orgSection(org, prs) {
  const repos = [...new Set(prs.map((p) => p.repo))];
  const repoLinks = repos
    .map((r) => `<a class="text-link" href="https://github.com/${escapeHtml(r)}/pulls?q=${encodeURIComponent(`is:pr is:merged author:${GITHUB_USER}`)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.split("/")[1])}</a>`)
    .join(", ");
  return `<section class="org" id="${escapeHtml(org.owner.toLowerCase())}">
    <div class="org-head">
      <h2>${escapeHtml(org.name)}</h2>
      <p>${prs.length} merged pull ${prs.length === 1 ? "request" : "requests"} to ${repoLinks}</p>
    </div>
    <div class="wall">
      ${prs.map(prCard).join("\n      ")}
    </div>
  </section>`;
}

function sitemap(paths) {
  const urls = paths.map((p) => `  <url><loc>${SITE_URL}/${p}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function rssFeed(all) {
  const items = all
    .filter((p) => isValidDate(p.date))
    .slice(0, 20)
    .map(
      (p) => `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${SITE_URL}/posts/${p.category}/${p.slug}.html</link>
      <guid>${SITE_URL}/posts/${p.category}/${p.slug}.html</guid>
      <pubDate>${p.date.toUTCString()}</pubDate>
      <category>${escapeHtml(p.category)}</category>
      <description>${escapeHtml(p.description)}</description>
    </item>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${SITE_NAME}</title>
    <link>${SITE_URL}/</link>
    <description>${escapeHtml(SITE_DESCRIPTION)}</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
fs.mkdirSync(DIST_DIR, { recursive: true });

const baseTemplate = fs.readFileSync(`${TEMPLATE_DIR}/base.html`, "utf-8");
const readFragment = (name) => fs.readFileSync(`${TEMPLATE_DIR}/${name}`, "utf-8");
const sitemapPaths = [];
const comments = giscusConfig();

// Collect posts
const posts = [];
const categoryDirs = fs
  .readdirSync(POSTS_DIR)
  .filter((f) => fs.statSync(path.join(POSTS_DIR, f)).isDirectory() && f !== "img")
  .sort();

for (const category of categoryDirs) {
  const categoryDir = path.join(POSTS_DIR, category);
  for (const file of fs.readdirSync(categoryDir).filter((f) => f.endsWith(".md"))) {
    const content = fs.readFileSync(path.join(categoryDir, file), "utf-8");
    const { attributes, body } = fm(content);
    const html = renderMarkdown(body);
    const slug = slugify(file);
    const date = new Date(attributes.date);
    if (!isValidDate(date)) {
      console.warn(`Warning: invalid date "${attributes.date}" in posts/${category}/${file}`);
    }
    posts.push({
      slug,
      title: attributes.title || slug,
      date,
      category,
      html,
      description: attributes.description || excerpt(html),
      minutes: readingMinutes(html),
    });
  }
}

// Newest first; undated posts sink to the bottom.
posts.sort((a, b) => {
  const av = isValidDate(a.date) ? a.date.getTime() : -Infinity;
  const bv = isValidDate(b.date) ? b.date.getTime() : -Infinity;
  return bv - av;
});

// Notes
const notes = [];
if (fs.existsSync(NOTES_DIR)) {
  for (const file of fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith(".md") && !/^readme/i.test(f))) {
    const { attributes, body } = fm(fs.readFileSync(path.join(NOTES_DIR, file), "utf-8"));
    const slug = file.replace(/\.md$/, "");
    const date = new Date(attributes.date || slug.replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2}).*/, "$1T$2:$3:00+08:00"));
    if (!isValidDate(date)) {
      console.warn(`Warning: note ${file} has no valid date; skipped`);
      continue;
    }
    const html = renderMarkdown(body);
    const quote = attributes.post ? posts.find((p) => `${p.category}/${p.slug}` === String(attributes.post)) : null;
    if (attributes.post && !quote) console.warn(`Warning: note ${file} quotes unknown post "${attributes.post}"`);
    const tag = attributes.tag ? String(attributes.tag).trim() : "";
    notes.push({ slug, date, html, quote, tag, plain: excerpt(html, 200) || "Note" });
  }
  // number oldest first (#1), show newest first
  notes.sort((a, b) => a.date - b.date).forEach((n, i) => (n.number = i + 1));
  notes.reverse();
}

// Sidebar counts
NAV_COUNTS.blog = posts.length;
NAV_COUNTS.notes = notes.length;

// Older / newer post links under a post (also used by the j/k keys)
function prevNext(post, base) {
  const i = posts.indexOf(post);
  const newer = posts[i - 1];
  const older = posts[i + 1];
  if (!newer && !older) return "";
  const link = (p, rel, label) =>
    p
      ? `<a class="pn-${rel}" rel="${rel}" href="${postHref(p, base)}"><span class="pn-label">${label}</span><span class="pn-title">${escapeHtml(p.title)}</span></a>`
      : "<span></span>";
  return `<nav class="prev-next" aria-label="More posts">
            ${link(older, "prev", "&larr; Older")}
            ${link(newer, "next", "Newer &rarr;")}
          </nav>`;
}

// Post pages: list pane + reading sheet
for (const post of posts) {
  const base = "../..";
  const key = `${post.category}/${post.slug}`;
  const meta = `<a href="${base}/categories/${escapeHtml(post.category)}.html">${escapeHtml(post.category)}</a><span>·</span><time datetime="${isoDate(post.date)}">${formatLong(post.date)}</time><span>·</span><span>${post.minutes} min read</span>`;
  const rel = `posts/${post.category}/${post.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${post.title} | ${SITE_NAME}`,
    description: post.description,
    content:
      sheet({
        meta,
        title: escapeHtml(post.title),
        toc: tocBlock(post.html),
        body: post.html,
        after: prevNext(post, base) + postComments(`posts/${key}`),
      }) + comments,
    list: writingList(posts, base, { activeKey: key }),
    primary: "detail",
    base,
    ogType: "article",
    nav: "blog",
    back: "blog.html",
    barTitle: "Writing",
  });
}

// Writing index: list pane + intro sheet; phones show the list
sitemapPaths.push("blog.html");
writePage("blog.html", {
  title: `Writing | ${SITE_NAME}`,
  description: "Notes about tech, thoughts about life, and things I am still figuring out.",
  content: sheet({ title: "Writing", body: fill(readFragment("writing-intro.html"), { base: "." }) }),
  list: writingList(posts, "."),
  primary: "list",
  base: ".",
  nav: "blog",
  barTitle: "Writing",
});

// Topic pages: the list narrowed to one topic
const categories = [...new Set(posts.map((p) => p.category))].sort();
for (const cat of categories) {
  const list = posts.filter((p) => p.category === cat);
  const ys = list.filter((p) => isValidDate(p.date)).map((p) => p.date.getUTCFullYear());
  const span = ys.length ? (Math.min(...ys) === Math.max(...ys) ? `in ${ys[0]}` : `from ${Math.min(...ys)} to ${Math.max(...ys)}`) : "";
  const rel = `categories/${cat}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${cat} | ${SITE_NAME}`,
    description: `${list.length} posts about ${cat}.`,
    content: sheet({
      meta: "Topic",
      title: escapeHtml(cat),
      body: `<p>${list.length} ${list.length === 1 ? "post" : "posts"} filed under ${escapeHtml(cat)}${span ? `, ${span}` : ""}.</p>
            <p><a href="../blog.html">All writing</a></p>`,
    }),
    list: writingList(list, "..", { title: cat, chips: false }),
    primary: "list",
    base: "..",
    nav: "blog",
    back: "blog.html",
    barTitle: cat,
  });
}

for (const note of notes) {
  const rel = `notes/${note.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${note.plain.slice(0, 60)} | ${SITE_NAME} notes`,
    description: note.plain,
    content: `<div class="card-page">
          ${noteCard(note, "..", { open: true })}
          <p class="back-link"><a href="../notes.html">&larr; All notes</a></p>
        </div>` + comments,
    base: "..",
    ogType: "article",
    nav: "notes",
    back: "notes.html",
    barTitle: "Notes",
  });
}

{
  const used = NOTE_TAGS.filter((t) => notes.some((n) => n.tag.toLowerCase() === t.toLowerCase()));
  const extra = [...new Set(notes.map((n) => n.tag).filter((t) => t && !NOTE_TAGS.some((k) => k.toLowerCase() === t.toLowerCase())))];
  const tags = [...used, ...extra];
  const chips = tags.length
    ? `<div class="chips pills" data-filter-group="notes" role="toolbar" aria-label="Filter notes">
          <button type="button" class="chip is-active" data-filter="" aria-pressed="true">All</button>
          ${tags.map((t) => `<button type="button" class="chip ${tagClass(t)}" data-filter="${escapeHtml(t)}" aria-pressed="false">${escapeHtml(t)}</button>`).join("\n          ")}
        </div>`
    : "";
  sitemapPaths.push("notes.html");
  writePage("notes.html", {
    title: `Notes | ${SITE_NAME}`,
    description: "Short notes from Jeff Chung.",
    content: `<div class="card-page">
          <header class="page-intro">
            <h1 class="page-title">Notes</h1>
            <p class="page-desc">Short thoughts, links I found, and things in progress. Longer ones go to <a href="./blog.html">Writing</a>.</p>
            ${chips}
          </header>
          <div class="note-stack" data-filter-target="notes">
            ${notes.length ? notes.map((n) => noteCard(n, ".")).join("\n          ") : `<p class="empty">No notes yet.</p>`}
          </div>
        </div>` + comments,
    base: ".",
    nav: "notes",
    barTitle: "Notes",
  });
  fs.writeFileSync(`${DIST_DIR}/notes.xml`, notesFeed(notes));
}

// Archive: every post by year
{
  const byYear = new Map();
  for (const p of posts) {
    const y = isValidDate(p.date) ? String(p.date.getUTCFullYear()) : "Undated";
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  let body = `<p>${posts.length} posts and ${notes.length} notes so far.</p>`;
  for (const [y, list] of byYear) {
    body += `
            <h3>${y}</h3>
            <ul class="dated">
              ${list.map((p) => `<li><time datetime="${isoDate(p.date)}">${isValidDate(p.date) ? `${pad(p.date.getUTCMonth() + 1)}/${pad(p.date.getUTCDate())}` : "--/--"}</time><a href="${postHref(p, ".")}">${escapeHtml(p.title)}</a></li>`).join("\n              ")}
            </ul>`;
  }
  sitemapPaths.push("archive.html");
  writePage("archive.html", {
    title: `Archive | ${SITE_NAME}`,
    description: `Every post on ${SITE_NAME}, by year.`,
    content: `<div class="card-page">${sheet({ title: "Archive", body })}</div>`,
    base: ".",
    nav: "archive",
    barTitle: "Archive",
  });
}

// PR wall: merged PRs to the organizations in PR_WALL_ORGS
let prSummary = null;
{
  const loaded = await loadPullRequests();
  const orgOf = (repo) => repo.split("/")[0].toLowerCase();
  const groups = PR_WALL_ORGS.map((org) => ({
    org,
    prs: loaded.prs
      .filter((p) => p.state === "merged" && p.merged_at && orgOf(p.repo) === org.owner.toLowerCase())
      .sort((a, b) => new Date(b.merged_at) - new Date(a.merged_at)),
  })).filter((g) => g.prs.length);
  const total = groups.reduce((n, g) => n + g.prs.length, 0);
  console.log(`PR wall: ${total} merged pull requests to ${groups.map((g) => g.org.name).join(", ")} (${loaded.source})`);
  const names = groups.map((g) => g.org.name);
  const nameList = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join("");
  prSummary = { total, groups: groups.map((g) => ({ owner: g.org.owner, name: g.org.name, count: g.prs.length })) };

  const jump = groups
    .map((g) => `<a href="#${escapeHtml(g.org.owner.toLowerCase())}">${escapeHtml(g.org.name)}</a> ${g.prs.length}`)
    .join(" · ");
  sitemapPaths.push("pr-wall.html");
  writePage("pr-wall.html", {
    title: `PR Wall | ${SITE_NAME}`,
    description: `${total} merged pull requests to ${nameList}.`,
    content: `<div class="card-page">${sheet({
      title: "PR Wall",
      body: total ? `<p>${total} merged pull requests to ${escapeHtml(nameList)}.</p><p>${jump}</p>` : `<p>No merged pull requests to show yet.</p>`,
      after: groups.map((g) => orgSection(g.org, g.prs)).join("\n"),
    })}</div>`,
    base: ".",
    nav: "prs",
    barTitle: "PR Wall",
  });
}

// Home
sitemapPaths.unshift("");
{
  const latest = posts[0];
  const sections = [];
  if (latest) {
    sections.push(`<section class="home-sec">
            <h2 class="label-serif">Latest</h2>
            <a class="latest" href="${postHref(latest, ".")}">
              <span class="latest-title">${escapeHtml(latest.title)}</span>
              <span class="latest-meta">${escapeHtml(latest.category)} · ${formatLong(latest.date)} · ${latest.minutes} min read</span>
              <span class="latest-excerpt">${escapeHtml(latest.description)}</span>
            </a>
          </section>`);
  }
  if (notes.length) {
    sections.push(`<section class="home-sec">
            <h2 class="label-serif">Notes</h2>
            <div class="note-stack compact">
              ${notes.slice(0, 2).map((n) => noteCard(n, ".")).join("\n              ")}
            </div>
            <a class="more" href="notes.html">All notes &rarr;</a>
          </section>`);
  }
  sections.push(`<section class="home-sec">
            <h2 class="label-serif">Writing</h2>
            <ul class="ym-list">
              ${posts
                .slice(latest ? 1 : 0, 7)
                .map((p) => `<li><time datetime="${isoDate(p.date)}">${isValidDate(p.date) ? `${p.date.getUTCFullYear()} · ${pad(p.date.getUTCMonth() + 1)}` : "undated"}</time><a href="${postHref(p, ".")}">${escapeHtml(p.title)}</a></li>`)
                .join("\n              ")}
            </ul>
            <a class="more" href="blog.html">All writing &rarr;</a>
          </section>`);
  sections.push(`<section class="home-sec">
            <h2 class="label-serif">Topics</h2>
            <p class="topics">${categories.map((c) => `<a href="categories/${escapeHtml(c)}.html">${escapeHtml(c)}</a> <span>${posts.filter((p) => p.category === c).length}</span>`).join("")}</p>
          </section>`);
  if (prSummary && prSummary.total) {
    sections.push(`<section class="home-sec">
            <h2 class="label-serif">Open source</h2>
            <p class="oss">${prSummary.total} merged pull requests to ${prSummary.groups
              .map((g) => `<a href="pr-wall.html#${escapeHtml(g.owner.toLowerCase())}">${escapeHtml(g.name)}</a>`)
              .join(", ")
              .replace(/, ([^,]*)$/, " and $1")}.</p>
          </section>`);
  }
  writePage("index.html", {
    title: `${SITE_NAME} | Jeff Chung`,
    description: SITE_DESCRIPTION,
    content: `<div class="card-page home">
          <header class="home-hello">
            <h1>Jeff Chung</h1>
            <div class="hello-body">${fill(readFragment("index.html"), { base: "." })}</div>
          </header>
          ${sections.join("\n          ")}
        </div>`,
    base: ".",
    nav: "home",
    barTitle: "foodchain.dev",
  });
}

// Static pages
for (const [page, title] of [["about", "About"], ["favourites", "Favourites"]]) {
  if (!fs.existsSync(`${TEMPLATE_DIR}/${page}.html`)) continue;
  sitemapPaths.push(`${page}.html`);
  writePage(`${page}.html`, {
    title: `${title} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    content: `<div class="card-page">${sheet({ title, body: fill(readFragment(`${page}.html`), { base: "." }) })}</div>`,
    base: ".",
    nav: page,
    barTitle: title,
  });
}

// Writing guide (not linked from the nav, not in the sitemap)
if (fs.existsSync("docs/writing-guide.md")) {
  const { attributes, body } = fm(fs.readFileSync("docs/writing-guide.md", "utf-8"));
  writePage("guide.html", {
    title: `${attributes.title || "Writing guide"} | ${SITE_NAME}`,
    description: "Formatting examples for foodchain posts.",
    content: `<div class="card-page">${sheet({ title: escapeHtml(attributes.title || "Writing guide"), body: renderMarkdown(body) })}</div>`,
    base: ".",
    barTitle: "Guide",
  });
}

// Feeds + static assets
fs.writeFileSync(`${DIST_DIR}/feed.xml`, rssFeed(posts));
fs.writeFileSync(`${DIST_DIR}/sitemap.xml`, sitemap(sitemapPaths));
fs.writeFileSync(`${DIST_DIR}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
fs.copyFileSync("styles.css", `${DIST_DIR}/styles.css`);
fs.copyFileSync("favicon.svg", `${DIST_DIR}/favicon.svg`);
copyDir(path.join(POSTS_DIR, "img"), path.join(DIST_DIR, "posts", "img"));
if (fs.existsSync("CNAME")) fs.copyFileSync("CNAME", `${DIST_DIR}/CNAME`);
console.log("Built: feed.xml, notes.xml, sitemap.xml, robots.txt; copied styles.css, favicon.svg, posts/img, CNAME");

console.log("\nBuild complete!");
