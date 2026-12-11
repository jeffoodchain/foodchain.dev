import fs from "fs";
import path from "path";
import fm from "front-matter";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import katex from "@traptitech/markdown-it-katex";
import mark from "markdown-it-mark";
import { createRequire } from "module";
import { fetchPreview } from "./scripts/link-preview.js";
import { NOTE_TYPES, noteType, noteTags } from "./scripts/note-lib.js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const POSTS_DIR = "posts";
const DIST_DIR = "dist";
const TEMPLATE_DIR = "templates";
const SITE_NAME = "Fu-Chuan Chung";
const SITE_URL = "https://foodchain.dev";
const SITE_DESCRIPTION =
  "Fu-Chuan Chung's personal blog: my life, my thoughts, and tech.";

// PR wall: public pull requests authored by this GitHub user.
const GITHUB_USER = "jeffoodchain";
const PR_SNAPSHOT = "prs.json"; // committed fallback, refreshed with `pnpm prs`
const PR_CACHE = ".cache/prs.json"; // local cache so `pnpm dev` doesn't hit the API on every save
const PR_CACHE_TTL_MS = 30 * 60 * 1000;
// Notes: short Substack-style posts, one Markdown file each in notes/.
const NOTES_DIR = "notes";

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
// Math: $inline$ and $$display$$ are rendered to HTML by KaTeX at build time.
// A typo shows as red source text instead of stopping the build.
const md = new MarkdownIt({ html: true, linkify: true })
  .use(katex, { throwOnError: false, errorColor: "#af3029" })
  .use(mark);
// The KaTeX stylesheet must match the KaTeX version that rendered the HTML
const KATEX_VERSION = createRequire(createRequire(import.meta.url).resolve("@traptitech/markdown-it-katex"))("katex/package.json").version;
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

  // Quotes and margin notes are handwritten; the hand differs for Chinese
  // and English, so each one is tagged with the language of its own text.
  html = html.replace(/<(blockquote|aside class="margin-note")>([\s\S]*?)<\/(blockquote|aside)>/g, (whole, open, inner, close) =>
    `<${open} lang="${htmlLang(detectLang("", inner))}">${inner}</${close}>`
  );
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

// Plain text from the start of some HTML. prose: only the running text, without
// pictures, quotes and margin notes (for previews of a post).
function excerpt(html, max = 160, { prose = false } = {}) {
  if (prose) html = html.replace(/<(figure|blockquote|aside)\b[\s\S]*?<\/\1>/g, " ");
  const text = html
    .replace(/<figcaption[\s\S]*?<\/figcaption>/g, " ")
    .replace(/<pre[\s\S]*?<\/pre>/g, " ")
    .replace(/<span class="mention-card"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/g, " ")
    .replace(/<\/?(?:a|em|strong|b|i|mark|code|span|sup|sub|small|kbd)\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
  if (text.length <= max) return text;
  // cut English at a space; Chinese can stop at any character
  const cut = text.slice(0, max);
  return `${/\w$/.test(cut) && /\w/.test(text[max]) ? cut.replace(/\s+\S*$/, "") : cut.trimEnd()}…`;
}

// Chinese or English. `lang: zh` / `lang: en` in front matter wins; otherwise
// a post is Chinese when it has at least as many Han characters as English words.
const LANGS = [
  { key: "zh", label: "中文", html: "zh-Hant" },
  { key: "en", label: "English", html: "en" },
];
function detectLang(attr, html) {
  const a = String(attr || "").toLowerCase();
  if (a.startsWith("zh")) return "zh";
  if (a.startsWith("en")) return "en";
  const text = html.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ");
  const han = (text.match(/[㐀-鿿豈-﫿]/g) || []).length;
  const words = (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
  return han > 0 && han >= words ? "zh" : "en";
}
const htmlLang = (lang) => (LANGS.find((l) => l.key === lang) || LANGS[1]).html;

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
    { key: "blog", label: "Writing", zh: "文章", href: "blog.html" },
    { key: "notes", label: "Notes", zh: "筆記", href: "notes.html" },
  ],
  [
    { key: "prs", label: "OSS Contribution", zh: "開源貢獻", href: "pr-wall.html" },
    { key: "resume", label: "Resume", zh: "履歷", href: "resume.html" },
    { key: "about", label: "About", zh: "關於", href: "about.html" },
    { key: "favourites", label: "Favourites", zh: "收藏", href: "favourites.html" },
  ],
];

const NAV_COUNTS = {};

function navHtml(active, base) {
  return NAV.map(
    (group) =>
      `<ul>${group
        .map(
          (i) =>
            `<li><a href="${base}/${i.href}"${i.key === active ? ' class="active" aria-current="page"' : ""}><span>${t(i.label, i.zh)}</span>${NAV_COUNTS[i.key] ? `<small>${NAV_COUNTS[i.key]}</small>` : ""}</a></li>`
        )
        .join("")}</ul>`
  ).join("\n          ");
}

// The same links in one line, for the bar across the top of every page
function navInline(active, base) {
  return NAV.flat()
    .map((i) => `<a href="${base}/${i.href}"${i.key === active ? ' class="active" aria-current="page"' : ""}>${t(i.label, i.zh)}</a>`)
    .join("");
}

// Chinese dates in the byline: 二〇二六年十二月七日
const ZH_DIGITS = "〇一二三四五六七八九";
function zhNumber(n) {
  if (n < 10) return ZH_DIGITS[n];
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? ZH_DIGITS[tens] : ""}十${n % 10 ? ZH_DIGITS[n % 10] : ""}`;
}
function zhDate(date) {
  if (!isValidDate(date)) return "";
  const year = String(date.getUTCFullYear()).replace(/\d/g, (d) => ZH_DIGITS[d]);
  return `${year}年${zhNumber(date.getUTCMonth() + 1)}月${zhNumber(date.getUTCDate())}日`;
}

// ---------------------------------------------------------------------------
// The site's own words in English and Chinese. Both are written into the
// page and html[data-ui] shows one (the 中 / EN button, kept in
// localStorage). Posts and notes themselves are not translated.
// ---------------------------------------------------------------------------
function t(en, zh) {
  return `<span class="ui-en">${en}</span><span class="ui-zh" lang="zh-Hant">${zh}</span>`;
}
const CATEGORY_ZH = { tech: "技術", life: "生活" };
const catLabel = (c) => t(escapeHtml(c), escapeHtml(CATEGORY_ZH[c] || c));
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// 2026年4月16日, or 4月16日 without the year
function zhDay(date, withYear = true) {
  if (!isValidDate(date)) return "未註明日期";
  return `${withYear ? `${date.getUTCFullYear()}年` : ""}${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

// layout "read": a post on the page; "single": any other page.
function renderPage({ title, description, content, base, layout = "single", ogType = "website", nav = "", path = "", barTitle = "", lang = "en" }) {
  return fill(baseTemplate, {
    htmlLang: htmlLang(lang),
    title: escapeHtml(title),
    description: escapeHtml(description || SITE_DESCRIPTION),
    ogType,
    content,
    base,
    canonical: `${SITE_URL}/${path}`,
    layout,
    nav: navHtml(nav, base),
    navInline: navInline(nav, base),
    // KaTeX's stylesheet and fonts load only on pages with math
    mathCss: content.includes('class="katex')
      ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css" />`
      : "",
    barTitle: barTitle || "foodchain.dev", // HTML: callers escape and translate it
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

// A sheet of ruled paper. The head is a newspaper story's: a red kicker,
// the headline, a standfirst (dek) and a byline between two hairlines.
function sheet({ meta = "", kicker = "", title, dek = "", byline = "", body, after = "", cls = "", toc = "", lang = "" }) {
  return `<article class="sheet ${cls}"${lang ? ` lang="${htmlLang(lang)}"` : ""}>
          <header class="sheet-head">
            ${kicker ? `<p class="kicker">${kicker}</p>` : ""}
            ${meta ? `<p class="sheet-meta">${meta}</p>` : ""}
            <h1 class="sheet-title">${title}</h1>
            ${dek ? `<p class="dek">${dek}</p>` : ""}
            ${byline ? `<p class="byline">${byline}</p>` : ""}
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
            <summary>${t("Contents", "目錄")} <span>${t(`${heads.length} sections`, `${heads.length} 節`)}</span></summary>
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

// How many of these are in one language (the 中文 / EN choice shows only those)
const countIn = (list, lang) => list.filter((x) => x.lang === lang).length;

// What an empty list says, per language filter
// (data-msg-*-ui-zh: the same in the Chinese interface)
const EMPTY_ATTRS = (noun) => {
  const zh = noun === "posts" ? "文章" : "筆記";
  return `data-msg="No ${noun} match." data-msg-zh="No ${noun} in Chinese yet." data-msg-en="No ${noun} in English yet." data-msg-ui-zh="沒有符合的${zh}。" data-msg-zh-ui-zh="還沒有中文的${zh}。" data-msg-en-ui-zh="還沒有英文的${zh}。"`;
};

// The Writing page (and each topic page): title, search, language switch,
// topic chips, and every post grouped by year.
// title, desc: HTML (already escaped and translated); search: words for the placeholder
function writingIndex(list, base, { title = t("Writing", "文章"), desc = "", chips = true, search = ["Search writing", "搜尋文章"] } = {}) {
  const cats = [...new Set(list.map((p) => p.category))].sort();
  const chipHtml =
    chips && cats.length > 1
      ? `<div class="chips" data-filter-group="writing" role="toolbar" aria-label="Filter by topic">
          <button type="button" class="chip is-active" data-filter="" aria-pressed="true">${t("All", "全部")}</button>
          ${cats.map((c) => `<button type="button" class="chip" data-filter="${escapeHtml(c)}" aria-pressed="false">${catLabel(c)}</button>`).join("\n          ")}
        </div>`
      : "";
  const byYear = new Map();
  for (const p of list) {
    const y = isValidDate(p.date) ? String(p.date.getUTCFullYear()) : t("Undated", "未註明日期");
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  const groups = [...byYear]
    .map(([y, ps]) => {
      const items = ps
        .map((p) => {
          const md = isValidDate(p.date) ? t(p.date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }), zhDay(p.date, false)) : "—";
          return `<li data-item data-tag="${escapeHtml(p.category)}" data-lang="${p.lang}" data-title="${escapeHtml(p.title.toLowerCase())}"><a class="list-item" href="${postHref(p, base)}"><span class="li-row"><span class="li-title"${p.lang === "zh" ? ' lang="zh-Hant"' : ""}>${escapeHtml(p.title)}</span><span class="li-leader" aria-hidden="true"></span><time class="li-date" datetime="${isoDate(p.date)}">${md}</time></span><span class="li-meta"><span>${catLabel(p.category)}</span><span>${t(`${p.minutes} min read`, `${p.minutes} 分鐘`)}</span></span></a></li>`;
        })
        .join("\n            ");
      return `<section class="year-group"><h3><span>${y}</span></h3><ul>
            ${items}
          </ul></section>`;
    })
    .join("\n          ");
  return `<div class="card-page writing">
        <header class="page-intro">
          <p class="kicker">${t(`Contents · ${countIn(list, "en")} ${countIn(list, "en") === 1 ? "post" : "posts"}`, `目錄 · ${countIn(list, "zh")} 篇`)}</p>
          <h1 class="page-title">${title}</h1>
          ${desc ? `<p class="page-desc">${desc}</p>` : ""}
          <label class="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" id="list-search" placeholder="${escapeHtml(search[0])}" data-placeholder-zh="${escapeHtml(search[1])}" data-placeholder-en="${escapeHtml(search[0])}" autocomplete="off" aria-label="Search posts" />
            <kbd>/</kbd>
          </label>
          ${chipHtml}
        </header>
        <div class="list-groups" data-filter-target="writing" data-search="list-search">
          ${groups}
          <p class="list-empty" hidden ${EMPTY_ATTRS("posts")}></p>
        </div>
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
            <h2 class="after-heading">${t("Comments", "留言")}</h2>
            <div class="giscus-host" data-term="${escapeHtml(term)}" data-autoload></div>
          </section>`;
}

function commentsDrawer(term, open) {
  if (!COMMENTS.categoryId) return "";
  return `<details class="comments-drawer" id="comments"${open ? " open" : ""}>
            <summary><span>${t("Comments", "留言")}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
            <div class="giscus-host" data-term="${escapeHtml(term)}"></div>
          </details>`;
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
const TPE = "Asia/Taipei";
function tpeParts(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TPE, year: "numeric", month: "long", day: "numeric", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return { ...parts, key: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// The same day in Chinese: { year, month, day, weekday: "星期一" }
function tpeZh(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("zh-TW", { timeZone: TPE, year: "numeric", month: "numeric", day: "numeric", weekday: "long" })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
}

// "Dec 6, 2026 21:40" / "2026年12月6日 21:40"
function noteTimeHtml(date) {
  const z = tpeZh(date);
  return t(escapeHtml(noteTime(date)), `${z.year}年${z.month}月${z.day}日 ${tpeParts(date).time}`);
}

function noteTime(date) {
  const p = tpeParts(date);
  return `${p.month.slice(0, 3)} ${p.day}, ${p.year} ${p.time}`;
}

function noteHref(note, base) {
  return `${base}/notes/${note.slug}.html`;
}

// The post a note links to (`post: tech/slug`), as a small card under the note
function linkedPost(post, base) {
  return `<a class="log-linked" href="${postHref(post, base)}"${post.lang === "zh" ? ' lang="zh-Hant"' : ""}>
              <span class="ll-label"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 15 15 9" /><path d="M11 6.5 13 4.5a4 4 0 0 1 5.5 5.5l-2 2" /><path d="M13 17.5 11 19.5A4 4 0 0 1 5.5 14l2-2" /></svg>${t("Linked post", "連結的文章")}</span>
              <span class="ll-title">${escapeHtml(post.title)}</span>
              <span class="ll-excerpt">${escapeHtml(post.description)}</span>
            </a>`;
}

// A note's type and tags, e.g. "想法 · #career #p2p"
const noteTypeLabel = (type) => t(NOTE_TYPES[type].en, NOTE_TYPES[type].zh);
function noteMeta(note) {
  if (!note.type && !note.tags.length) return "";
  const parts = [];
  if (note.type) parts.push(`<span class="lm-type">${noteTypeLabel(note.type)}</span>`);
  if (note.tags.length) parts.push(`<span class="lm-tags">${note.tags.map((tag) => `<span class="lm-tag">#${escapeHtml(tag)}</span>`).join(" ")}</span>`);
  return `<p class="log-meta">${parts.join('<span class="lm-sep" aria-hidden="true"> · </span>')}</p>`;
}

// One note: time on the left, text on the right, optional linked post.
// withDate: show the day in the margin too (when entries are not grouped by day).
function noteEntry(note, base, { open = false, withDate = false } = {}) {
  const href = noteHref(note, base);
  const p = tpeParts(note.date);
  const body = atBase(note.html, base).replace(/src="\.\.\/img\//g, `src="${base}/posts/img/`);
  // data-item, data-type and data-tags: the type and tag chips on the Notes page
  return `<article class="log-entry" id="${escapeHtml(note.slug)}" data-item data-type="${note.type || ""}" data-tags="${escapeHtml(note.tags.join(" "))}">
          <a class="log-time" href="${href}" title="${escapeHtml(noteTime(note.date))}"><time datetime="${note.date.toISOString()}">${withDate ? `<span class="lt-day">${p.month.slice(0, 3)} ${p.day}</span>` : ""}${p.time}</time></a>
          <div class="log-main">
            <div class="log-body"${note.lang === "zh" ? ' lang="zh-Hant"' : ""}>
              ${body}
            </div>
            ${noteMeta(note)}
            ${note.quote ? linkedPost(note.quote, base) : ""}
            ${commentsDrawer(`notes/${note.slug}`, open)}
          </div>
        </article>`;
}

// Notes grouped by day (Taipei time), newest first
function noteDays(list, base, opts = {}) {
  const days = new Map();
  for (const n of list) {
    const p = tpeParts(n.date);
    if (!days.has(p.key)) days.set(p.key, { p, notes: [] });
    days.get(p.key).notes.push(n);
  }
  return [...days.values()]
    .map(
      ({ p, notes }) => `<section class="log-day">
          <h2 class="log-date"><span class="ld-num">${p.day}</span><span class="ld-rest"><span>${t(`${p.month} ${p.year}`, `${tpeZh(notes[0].date).year}年${tpeZh(notes[0].date).month}月`)}</span><small>${t(p.weekday, tpeZh(notes[0].date).weekday)}</small></span></h2>
          ${notes.map((n) => noteEntry(n, base, opts)).join("\n          ")}
        </section>`
    )
    .join("\n        ");
}

// Notes page: one row of type chips and one of tag chips (most used first).
// Only types and tags that some note has; a row with nothing to pick is left out.
function noteChips(list) {
  const types = Object.keys(NOTE_TYPES).filter((k) => list.some((n) => n.type === k));
  const counts = new Map();
  for (const n of list) for (const tag of n.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
  const row = (attr, label, chips) =>
    chips.length
      ? `<div class="chips" data-filter-group="notes" data-filter-attr="${attr}" role="toolbar" aria-label="${label}">
            <button type="button" class="chip is-active" data-filter="" aria-pressed="true">${t("All", "全部")}</button>
            ${chips.map(([value, text]) => `<button type="button" class="chip" data-filter="${escapeHtml(value)}" aria-pressed="false">${text}</button>`).join("\n            ")}
          </div>`
      : "";
  const html = [
    row("type", "Filter by type", types.map((k) => [k, noteTypeLabel(k)])),
    row("tags", "Filter by tag", tags.map((tag) => [tag, `#${escapeHtml(tag)}`])),
  ].filter(Boolean);
  return html.length ? `<div class="note-filters">\n          ${html.join("\n          ")}\n        </div>` : "";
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
${[n.type, ...n.tags].filter(Boolean).map((c) => `      <category>${escapeHtml(c)}</category>\n`).join("")}      <description>${escapeHtml(atBase(n.html, SITE_URL))}</description>
    </item>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${SITE_NAME} · notes</title>
    <link>${SITE_URL}/notes.html</link>
    <description>Short notes from ${SITE_NAME}</description>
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
    "User-Agent": "personal-blog-build",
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
        <time class="pr-merged" datetime="${isoDate(merged)}">${t(`Merged ${formatLong(merged)}`, `合併於 ${zhDay(merged)}`)}</time>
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
      <p>${t(`${prs.length} merged pull ${prs.length === 1 ? "request" : "requests"} to ${repoLinks}`, `合併進 ${repoLinks} 的 PR 共 ${prs.length} 個`)}</p>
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
      summary: attributes.description ? String(attributes.description) : "",
      minutes: readingMinutes(html),
      lang: detectLang(attributes.lang, html),
      notes: [],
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
    const type = noteType(attributes.type);
    if (attributes.type && !type) console.warn(`Warning: note ${file} has unknown type "${attributes.type}" (use ${Object.keys(NOTE_TYPES).join(", ")})`);
    notes.push({ slug, date, html, quote, type, tags: noteTags(attributes.tags), lang: detectLang(attributes.lang, html), plain: excerpt(html, 200) || "Note" });
  }
  notes.sort((a, b) => b.date - a.date); // newest first
  // backlinks: each post knows the notes that link to it
  for (const n of notes) if (n.quote) n.quote.notes.push(n);
}

// ---------------------------------------------------------------------------
// Mentions and link cards, like Notion
//   @slug, @category/slug, or a bare link to one of my posts inside a
//   sentence  -> a mention: the post's title, with a preview card on hover
//   a link alone on its own line -> a bookmark card. My posts: built from
//   the post. Other sites: title, description, image and icon read from the
//   page at build time.
//   A bare link to another site inside a sentence -> its icon and title.
// Links to my own pages are written as %%BASE%%/..., filled in per page.
// ---------------------------------------------------------------------------
const LINK_CACHE = ".cache/link-previews.json"; // so `pnpm dev` does not refetch on every save
const OWN_SITE = /^https?:\/\/(?:www\.)?foodchain\.dev(?=\/|$)/i;

function atBase(html, base) {
  return html.replace(/%%BASE%%/g, base);
}

function ownPost(href) {
  const m = String(href)
    .replace(OWN_SITE, "")
    .match(/^\/?posts\/([\w-]+)\/([\w.-]+?)(?:\.html)?\/?(?:[?#].*)?$/);
  return m ? posts.find((p) => p.category === m[1] && p.slug === m[2]) || null : null;
}

function postByMention(ref) {
  if (ref.includes("/")) {
    const [c, s] = ref.split("/");
    return posts.find((p) => p.category === c && p.slug === s) || null;
  }
  const hits = posts.filter((p) => p.slug === ref);
  return hits.length === 1 ? hits[0] : null;
}

const decodeAttr = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const isExternal = (href) => /^https?:\/\//i.test(href) && !OWN_SITE.test(href);
const hostOf = (href) => new URL(href).hostname.replace(/^www\./, "");
function shortUrl(href) {
  const u = new URL(href);
  const rest = (u.pathname + u.search).replace(/\/$/, "");
  const s = u.hostname.replace(/^www\./, "") + rest;
  return s.length > 48 ? `${s.slice(0, 47)}…` : s;
}
// bare link: the text is the URL itself (linkify, or <url>)
function isBare(href, text) {
  const t = decodeAttr(text).trim().replace(/\/$/, "");
  const h = href.replace(/\/$/, "");
  return t === h || `http://${t}` === h || `https://${t}` === h;
}

const zhAttr = (p) => (p.lang === "zh" ? ' lang="zh-Hant"' : "");
const postDateText = (p) => (p.lang === "zh" ? `${zhDate(p.date)} · ${p.minutes} 分鐘` : `${formatLong(p.date)} · ${p.minutes} min read`);
const PAGE_ICON = '<svg class="mention-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>';
const favicon = (src, cls) =>
  src ? `<img class="${cls}" src="${escapeHtml(src)}" alt="" width="16" height="16" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : "";

function postMention(p) {
  return `<a class="mention" href="%%BASE%%/posts/${p.category}/${p.slug}.html"${zhAttr(p)}>${PAGE_ICON}<span class="mention-title">${escapeHtml(p.title)}</span><span class="mention-card" aria-hidden="true"><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.category)} · ${postDateText(p)}</small>${p.description ? `<i>${escapeHtml(p.description)}</i>` : ""}</span></a>`;
}

function postBookmark(p) {
  return `<a class="bookmark own" href="%%BASE%%/posts/${p.category}/${p.slug}.html"${zhAttr(p)}><span class="bm-text"><span class="bm-kicker">${SITE_NAME} · ${escapeHtml(p.category)}</span><span class="bm-title">${escapeHtml(p.title)}</span>${p.description ? `<span class="bm-desc">${escapeHtml(p.description)}</span>` : ""}<span class="bm-url">${postDateText(p)}</span></span></a>`;
}

function linkMention(href, pv) {
  const title = pv && pv.title ? (pv.title.length > 70 ? `${pv.title.slice(0, 69)}…` : pv.title) : shortUrl(href);
  return `<a class="mention ext" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(href)}">${favicon(pv && pv.icon, "mention-favicon")}<span class="mention-title">${escapeHtml(title)}</span></a>`;
}

function linkBookmark(href, pv, text) {
  const title = (pv && pv.title) || (isBare(href, text) ? hostOf(href) : decodeAttr(text.replace(/<[^>]+>/g, "")));
  return `<a class="bookmark" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span class="bm-text"><span class="bm-title">${escapeHtml(title)}</span>${pv && pv.description ? `<span class="bm-desc">${escapeHtml(pv.description)}</span>` : ""}<span class="bm-url">${favicon(pv && pv.icon, "bm-favicon")}${escapeHtml(shortUrl(href))}</span></span>${pv && pv.image ? `<span class="bm-image"><img src="${escapeHtml(pv.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()" /></span>` : ""}</a>`;
}

// links as markdown-it writes them (external ones open in a new tab)
const A_OPEN = '<a href="([^"]+)"(?: target="_blank" rel="noopener noreferrer")?>';
// (the text may hold tags such as <em>, but not another link)
const BOOKMARK_RE = new RegExp(`<p>\\s*${A_OPEN}((?:(?!<\\/?a\\b)[\\s\\S])*?)<\\/a>\\s*<\\/p>`, "g");
const INLINE_RE = new RegExp(`${A_OPEN}([^<]*)<\\/a>`, "g");

// External URLs that need a preview: bookmarks, and bare inline links
function externalLinks(html) {
  const urls = new Set();
  for (const m of html.matchAll(BOOKMARK_RE)) if (isExternal(decodeAttr(m[1]))) urls.add(decodeAttr(m[1]));
  for (const m of html.matchAll(INLINE_RE)) if (isExternal(decodeAttr(m[1])) && isBare(decodeAttr(m[1]), m[2])) urls.add(decodeAttr(m[1]));
  return urls;
}

async function loadPreviews(htmls) {
  const cache = readJson(LINK_CACHE) || {};
  const wanted = new Set(htmls.flatMap((h) => [...externalLinks(h)]));
  const missing = [...wanted].filter((u) => !cache[u]);
  if (missing.length && process.env.OFFLINE !== "1") {
    const queue = [...missing];
    const worker = async () => {
      for (let url; (url = queue.shift()); ) {
        try {
          cache[url] = await fetchPreview(url);
          console.log(`Link preview: ${url}`);
        } catch (err) {
          console.warn(`Warning: no preview for ${url} (${err.message})`);
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    const kept = Object.fromEntries(Object.entries(cache).filter(([u]) => wanted.has(u)).sort());
    fs.mkdirSync(path.dirname(LINK_CACHE), { recursive: true });
    fs.writeFileSync(LINK_CACHE, JSON.stringify(kept, null, 2) + "\n");
  }
  return cache;
}

// Turn links and @mentions into mentions and cards; returns the new HTML and
// the posts it mentions (so those posts can list the note as a backlink).
function enrich(html, previews) {
  const mentioned = new Set();
  html = html.replace(BOOKMARK_RE, (whole, rawHref, text) => {
    const href = decodeAttr(rawHref);
    const p = ownPost(href);
    if (p) {
      mentioned.add(p);
      return postBookmark(p);
    }
    return isExternal(href) ? linkBookmark(href, previews[href], text) : whole;
  });
  html = html.replace(INLINE_RE, (whole, rawHref, text) => {
    const href = decodeAttr(rawHref);
    if (!isBare(href, text)) return whole;
    const p = ownPost(href);
    if (p) {
      mentioned.add(p);
      return postMention(p);
    }
    return isExternal(href) ? linkMention(href, previews[href]) : whole;
  });
  // @mentions in text, not inside links, code or math
  let skip = 0;
  let mathDepth = 0;
  html = html
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (part.startsWith("<")) {
        if (mathDepth) {
          if (/^<span\b/.test(part)) mathDepth++;
          else if (part === "</span>") mathDepth--;
        } else if (/^<span class="katex/.test(part)) mathDepth = 1;
        else if (/^<(a|code|pre|kbd)\b/.test(part)) skip++;
        else if (/^<\/(a|code|pre|kbd)>/.test(part)) skip--;
        return part;
      }
      if (skip || mathDepth || !part.includes("@")) return part;
      return part.replace(/(^|[\s(（「『，、：；])@([A-Za-z0-9_-]+(?:\/[\w-]+(?:\.[\w-]+)*)?)/g, (whole, pre, ref) => {
        const p = postByMention(ref);
        if (!p) return whole;
        mentioned.add(p);
        return pre + postMention(p);
      });
    })
    .join("");
  return { html, mentioned };
}

const guideMd = fs.existsSync("docs/writing-guide.md") ? fm(fs.readFileSync("docs/writing-guide.md", "utf-8")) : null;
const guideHtml = guideMd ? renderMarkdown(guideMd.body) : "";
const previews = await loadPreviews([...posts.map((p) => p.html), ...notes.map((n) => n.html), guideHtml]);
for (const p of posts) p.html = enrich(p.html, previews).html;
for (const n of notes) {
  const { html, mentioned } = enrich(n.html, previews);
  n.html = html;
  // a note that mentions or cards a post shows up under that post too
  for (const p of mentioned) if (p !== n.quote && !p.notes.includes(n)) p.notes.push(n);
}
for (const p of posts) p.notes.sort((a, b) => b.date - a.date);

// Sidebar counts
NAV_COUNTS.blog = t(countIn(posts, "en"), countIn(posts, "zh"));
NAV_COUNTS.notes = notes.length;

// Under a post: the notes that link to it
function backlinks(post, base) {
  if (!post.notes.length) return "";
  return `<section class="backlinks">
            <h2 class="after-heading">${t("Notes that link here", "提到這篇的筆記")}</h2>
            <ul>
              ${post.notes
                .map(
                  (n) => `<li><a href="${noteHref(n, base)}"><time datetime="${n.date.toISOString()}">${noteTimeHtml(n.date)}</time><span${n.lang === "zh" ? ' lang="zh-Hant"' : ""}>${escapeHtml(excerpt(n.html, 140))}</span></a></li>`
                )
                .join("\n              ")}
            </ul>
          </section>`;
}

// Older / newer post links under a post (also used by the j/k keys)
function prevNext(post, base) {
  const same = posts.filter((p) => p.lang === post.lang);
  const i = same.indexOf(post);
  const newer = same[i - 1];
  const older = same[i + 1];
  if (!newer && !older) return "";
  const link = (p, rel, label) =>
    p
      ? `<a class="pn-${rel}" rel="${rel}" href="${postHref(p, base)}"><span class="pn-label">${label}</span><span class="pn-title">${escapeHtml(p.title)}</span></a>`
      : "<span></span>";
  return `<nav class="prev-next" aria-label="More posts">
            ${link(older, "prev", t("&lsaquo; Older", "&lsaquo; 上一篇"))}
            ${link(newer, "next", t("Newer &rsaquo;", "下一篇 &rsaquo;"))}
          </nav>
          <p class="pos">${same.length - i} / ${same.length}</p>`;
}

// Post pages: list pane + reading sheet
for (const post of posts) {
  const base = "../..";
  const key = `${post.category}/${post.slug}`;
  const zh = post.lang === "zh";
  const sep = '<span class="sep">·</span><wbr>'; // <wbr>: the line may break after a dot
  const kicker = `<a href="${base}/categories/${escapeHtml(post.category)}.html">${catLabel(post.category)}</a>`;
  const byline = zh
    ? `<span class="part">文／鍾富全</span>${sep}<time class="part" datetime="${isoDate(post.date)}">${zhDate(post.date)}</time>${sep}<span class="part">閱讀約 ${post.minutes} 分鐘</span>`
    : `<span class="part">By ${SITE_NAME}</span>${sep}<time class="part" datetime="${isoDate(post.date)}">${formatLong(post.date)}</time>${sep}<span class="part">${post.minutes} min read</span>`;
  const rel = `posts/${post.category}/${post.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${post.title} | ${SITE_NAME}`,
    description: post.description,
    content:
      sheet({
        kicker,
        title: escapeHtml(post.title),
        dek: post.summary ? escapeHtml(post.summary) : "",
        byline,
        toc: tocBlock(post.html),
        body: atBase(post.html, base),
        lang: post.lang,
        cls: "post",
        after: prevNext(post, base) + backlinks(post, base) + postComments(`posts/${key}`),
      }) + comments,
    lang: post.lang,
    layout: "read",
    base,
    ogType: "article",
    nav: "blog",
    barTitle: t("Writing", "文章"),
  });
}

// Writing index: every post, with search and filters
sitemapPaths.push("blog.html");
writePage("blog.html", {
  title: `Writing | ${SITE_NAME}`,
  description: "Notes about tech, thoughts about life, and things I am still figuring out.",
  content: writingIndex(posts, ".", {
    desc: t("Notes about tech, thoughts about life, and things I am still figuring out.", "關於科技的筆記、對生活的想法，還有一些我還在摸索的事。"),
  }),
  base: ".",
  nav: "blog",
  barTitle: t("Writing", "文章"),
});

// Topic pages: the list narrowed to one topic
const categories = [...new Set(posts.map((p) => p.category))].sort();
for (const cat of categories) {
  const list = posts.filter((p) => p.category === cat);
  const ys = list.filter((p) => isValidDate(p.date)).map((p) => p.date.getUTCFullYear());
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const span = ys.length ? (lo === hi ? [`in ${lo}`, `${lo} 年`] : [`from ${lo} to ${hi}`, `${lo}–${hi} 年`]) : null;
  const zhCat = escapeHtml(CATEGORY_ZH[cat] || cat);
  const rel = `categories/${cat}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${cat} | ${SITE_NAME}`,
    description: `${list.length} posts about ${cat}.`,
    content: writingIndex(list, "..", {
      title: catLabel(cat),
      chips: false,
      search: [`Search ${cat}`, `搜尋${CATEGORY_ZH[cat] || cat}`],
      desc: t(
        `Posts filed under ${escapeHtml(cat)}${span ? `, ${span[0]}` : ""}. <a href="../blog.html">All writing</a>`,
        `歸在「${zhCat}」的文章${span ? `，${span[1]}` : ""}。<a href="../blog.html">所有文章</a>`
      ),
    }),
    base: "..",
    nav: "blog",
    barTitle: catLabel(cat),
  });
}

for (const note of notes) {
  const rel = `notes/${note.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${note.plain.slice(0, 60)} | ${SITE_NAME} · notes`,
    description: note.plain,
    content: `<div class="card-page">
          <div class="log">
            ${noteDays([note], "..", { open: true })}
          </div>
          <p class="back-link"><a href="../notes.html">&larr; ${t("All notes", "所有筆記")}</a></p>
        </div>` + comments,
    base: "..",
    ogType: "article",
    lang: note.lang,
    nav: "notes",
    barTitle: t("Notes", "筆記"),
  });
}

{
  sitemapPaths.push("notes.html");
  writePage("notes.html", {
    title: `Notes | ${SITE_NAME}`,
    description: `Short notes from ${SITE_NAME}.`,
    content: `<div class="card-page">
          <header class="page-intro">
            <h1 class="page-title">${t("Notes", "筆記")}</h1>
            <p class="page-desc">${t(
              'Short thoughts, links I found, and things in progress. Longer ones go to <a href="./blog.html">Writing</a>.',
              '隨手的想法、找到的連結、還在進行中的事。長一點的會寫成<a href="./blog.html">文章</a>。'
            )}</p>
          </header>
          ${noteChips(notes)}
          <div class="log" data-filter-target="notes" data-all-langs>
            ${notes.length ? `${noteDays(notes, ".")}\n            <p class="list-empty" hidden ${EMPTY_ATTRS("notes")}></p>` : `<p class="empty">${t("No notes yet.", "還沒有筆記。")}</p>`}
          </div>
        </div>` + comments,
    base: ".",
    nav: "notes",
    barTitle: t("Notes", "筆記"),
  });
  fs.writeFileSync(`${DIST_DIR}/notes.xml`, notesFeed(notes));
}

// PR wall: merged PRs to the organizations in PR_WALL_ORGS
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

  const jump = groups
    .map((g) => `<a href="#${escapeHtml(g.org.owner.toLowerCase())}">${escapeHtml(g.org.name)}</a> ${g.prs.length}`)
    .join(" · ");
  sitemapPaths.push("pr-wall.html");
  writePage("pr-wall.html", {
    title: `OSS Contribution | ${SITE_NAME}`,
    description: `${total} merged pull requests to ${nameList}.`,
    content: `<div class="card-page">${sheet({
      title: t("OSS Contribution", "開源貢獻"),
      body: total
        ? `<p>${t(`${total} merged pull requests to ${escapeHtml(nameList)}.`, `合併進 ${escapeHtml(names.join("、"))} 的 PR 共 ${total} 個。`)}</p><p>${jump}</p>`
        : `<p>${t("No merged pull requests to show yet.", "還沒有合併的 PR。")}</p>`,
      after: groups.map((g) => orgSection(g.org, g.prs)).join("\n"),
    })}</div>`,
    base: ".",
    nav: "prs",
    barTitle: t("OSS Contribution", "開源貢獻"),
  });
}

// Home: my name and a line about the site, the latest post as a feature
// (with its first picture), then Tech and Life lists beside a box of notes.
// Every post shows only in its own language (class ui-en / ui-zh).
sitemapPaths.unshift("");
{
  const shortDate = (d) => (isValidDate(d) ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "Undated");
  const zh = (x) => (x.lang === "zh" ? ' lang="zh-Hant"' : "");
  const LANG_CLASS = { en: "ui-en", zh: "ui-zh" };
  const leadOf = { en: posts.find((p) => p.lang === "en"), zh: posts.find((p) => p.lang === "zh") };
  // The first picture in a post, as a path from the home page
  const coverOf = (p) => {
    const m = p.html.match(/<figure><img src="([^"]+)"/);
    if (!m) return "";
    const src = m[1].replace(/&amp;/g, "&");
    if (src.startsWith("../img/")) return `posts/img/${src.slice(7)}`;
    return /^https?:\/\//.test(src) ? src : "";
  };
  const meta = (p) => t(`${shortDate(p.date)} · ${p.minutes} min read`, `${zhDay(p.date)} · ${p.minutes} 分鐘`);

  const feature = ["en", "zh"]
    .map((lang) => {
      const p = leadOf[lang];
      if (!p) return `<p class="feature-empty ${LANG_CLASS[lang]}">${lang === "zh" ? "還沒有中文文章。" : "No posts in English yet."}</p>`;
      const cover = coverOf(p);
      return `<article class="feature ${LANG_CLASS[lang]}${cover ? " has-cover" : ""}"${zh(p)}>
            <div class="feature-text">
              <p class="kicker">${t("Latest", "最新")} · <a href="categories/${escapeHtml(p.category)}.html">${catLabel(p.category)}</a></p>
              <h2 class="feature-title"><a href="${postHref(p, ".")}">${escapeHtml(p.title)}</a></h2>
              ${p.summary ? `<p class="feature-dek">${escapeHtml(p.summary)}</p>` : ""}
              <p class="feature-excerpt">${escapeHtml(excerpt(p.html, p.lang === "zh" ? 110 : 220, { prose: true }))}</p>
              <p class="feature-meta">${meta(p)}</p>
              <a class="more" href="${postHref(p, ".")}">${t("Continue reading", "繼續閱讀")} &rarr;</a>
            </div>
            ${cover ? `<a class="feature-cover" href="${postHref(p, ".")}" tabindex="-1" aria-hidden="true"><img src="${escapeHtml(cover)}" alt="" loading="lazy" /></a>` : ""}
          </article>`;
    })
    .join("\n          ");

  const shelves = [];
  for (const cat of categories) {
    if (!posts.some((p) => p.category === cat)) continue;
    const zhCat = escapeHtml(CATEGORY_ZH[cat] || cat);
    const rows = ["en", "zh"]
      .map((lang) => {
        const list = posts.filter((p) => p.lang === lang && p.category === cat && p !== leadOf[lang]).slice(0, 5);
        if (list.length) {
          return list
            .map(
              (p) => `<li class="${LANG_CLASS[lang]}"><a class="row" href="${postHref(p, ".")}"${zh(p)}>
                  <span class="row-title">${escapeHtml(p.title)}</span>
                  <span class="row-desc">${escapeHtml(p.summary || excerpt(p.html, p.lang === "zh" ? 60 : 110, { prose: true }))}</span>
                  <span class="row-meta">${meta(p)}</span>
                </a></li>`
            )
            .join("\n                ");
        }
        // nothing left in this language: only the feature above, or none at all
        const onlyLead = leadOf[lang] && leadOf[lang].category === cat;
        const text =
          lang === "zh"
            ? onlyLead ? "目前只有上面那篇。" : `還沒有中文的${zhCat}文章。`
            : onlyLead ? "Just the one above so far." : `No ${escapeHtml(cat)} posts in English yet.`;
        return `<li class="row-empty ${LANG_CLASS[lang]}">${text}</li>`;
      })
      .join("\n                ");
    shelves.push(`<section class="shelf">
              <h2 class="shelf-head"><a href="categories/${escapeHtml(cat)}.html">${t(escapeHtml(capital(cat)), zhCat)}</a><a class="shelf-all" href="categories/${escapeHtml(cat)}.html">${t("All", "全部")} &rarr;</a></h2>
              <ul class="rows">
                ${rows}
              </ul>
            </section>`);
  }

  const notesBox = notes.length
    ? `<aside class="notes-box">
            <h2 class="shelf-head"><a href="notes.html">${t("Notes", "筆記")}</a><a class="shelf-all" href="notes.html">${t("All", "全部")} &rarr;</a></h2>
            ${notes
              .slice(0, 5)
              .map(
                (n) => `<a class="brief" href="${noteHref(n, ".")}">
              <span class="brief-date">${noteTimeHtml(n.date)}</span>
              <span class="brief-text"${zh(n)}>${escapeHtml(excerpt(n.html, 150))}</span>
              ${n.quote ? `<span class="brief-link">${t(`On &ldquo;${escapeHtml(n.quote.title)}&rdquo;`, `關於「${escapeHtml(n.quote.title)}」`)}</span>` : ""}
            </a>`
              )
              .join("\n            ")}
          </aside>`
    : "";

  const mottoEn = fill(readFragment("index.html"), { base: "." });
  const mottoZh = fs.existsSync(`${TEMPLATE_DIR}/index.zh.html`) ? fill(readFragment("index.zh.html"), { base: "." }) : mottoEn;
  writePage("index.html", {
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    content: `<div class="card-page home">
          <header class="masthead">
            <h1 class="mast-title">${SITE_NAME}</h1>
            <div class="motto"><div class="ui-en">${mottoEn}</div><div class="ui-zh" lang="zh-Hant">${mottoZh}</div></div>
          </header>
          ${feature}
          <div class="home-grid">
            <div class="home-main">
            ${shelves.join("\n            ")}
            </div>
          ${notesBox}
          </div>
        </div>`,
    base: ".",
    nav: "home",
    barTitle: t(`No. ${posts.length}`, `第 ${posts.length} 期`),
  });
}

// Static pages
for (const [page, title, zhTitle] of [["about", "About", "關於"], ["favourites", "Favourites", "收藏"]]) {
  if (!fs.existsSync(`${TEMPLATE_DIR}/${page}.html`)) continue;
  sitemapPaths.push(`${page}.html`);
  writePage(`${page}.html`, {
    title: `${title} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    content: `<div class="card-page">${sheet({ title: t(title, zhTitle), body: fill(readFragment(`${page}.html`), { base: "." }) })}</div>`,
    base: ".",
    nav: page,
    barTitle: t(title, zhTitle),
  });
}

// Writing guide (not linked from the nav, not in the sitemap)
if (guideMd) {
  const { attributes } = guideMd;
  const body = atBase(enrich(guideHtml, previews).html, ".");
  writePage("guide.html", {
    title: `${attributes.title || "Writing guide"} | ${SITE_NAME}`,
    description: "Formatting examples for posts on this site.",
    content: `<div class="card-page">${sheet({ title: escapeHtml(attributes.title || "Writing guide"), body })}</div>`,
    lang: detectLang(attributes.lang, guideHtml),
    base: ".",
    barTitle: t("Guide", "寫作指南"),
  });
}

// Resume: a page of its own (templates/resume.html, resume.css), in English.
// Experience, Education, Talks, Projects and articles published elsewhere (e.g. Medium)
// come from resume.md; Writing also lists this blog's tech posts.
// "OSS Contribution" links to pr-wall.html.
{
  const cv = fs.existsSync("resume.md") ? fm(fs.readFileSync("resume.md", "utf-8")).attributes : {};
  const name = cv.name || SITE_NAME;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthYear = (d) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  // YAML gives a Date for 2026-08-09; "2026-08" or "Spring 2025" stay text
  // "Jun 2026 – Nov 2026" may wrap at the dash, never inside "Jun 2026"
  const whenText = (v) =>
    (v instanceof Date && isValidDate(v) ? monthYear(v) : escapeHtml(String(v ?? ""))).replace(/([A-Z][a-z]{2}) (\d{4})/g, "$1&nbsp;$2");
  const ext = (url) => (/^https?:/.test(url) ? ' target="_blank" rel="noopener noreferrer"' : "");
  const link = (url, text) => (url ? `<a href="${escapeHtml(url)}"${ext(url)}>${text}</a>` : text);
  const entry = (when, body) => `<li>
          <div class="cv-when">${when}</div>
          <div class="cv-card">${when ? `<span class="cv-when-inline">${when}</span>` : ""}${body}</div>
        </li>`;
  // Bullets; [text](https://…) in a bullet becomes a link
  const points = (items) =>
    items && items.length
      ? `<ul class="cv-points">${items
          .map((x) => `<li>${escapeHtml(String(x)).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, text, url) => link(url, text))}</li>`)
          .join("")}</ul>`
      : "";
  const chips = (items) => (items.length ? `<ul class="cv-chips">${items.map((x) => `<li>${x}</li>`).join("")}</ul>` : "");

  const talks = (cv.talks || []).map((tk) =>
    entry(
      whenText(tk.date),
      `<h3>${link(tk.url || tk.video, escapeHtml(tk.title || ""))}</h3>
            ${tk.event ? `<p class="cv-sub">${escapeHtml(tk.event)}</p>` : ""}
            ${tk.about ? `<p class="cv-text">${escapeHtml(tk.about)}</p>` : ""}
            ${chips([tk.slides && link(tk.slides, "Slides"), tk.video && link(tk.video, "Video")].filter(Boolean))}`
    )
  );

  const projects = (cv.projects || []).map((pj) =>
    entry(
      whenText(pj.when),
      `<h3>${link(pj.url, escapeHtml(pj.name || ""))}</h3>
            ${pj.role ? `<p class="cv-sub">${escapeHtml(pj.role)}</p>` : ""}
            ${pj.about ? `<p class="cv-text">${escapeHtml(pj.about)}</p>` : ""}
            ${points(pj.points)}
            ${chips((pj.tags || []).map((x) => escapeHtml(String(x))))}`
    )
  );

  const role = (xp) =>
    entry(
      whenText(xp.when),
      `<h3>${escapeHtml(xp.role || "")}</h3>
            ${xp.org ? `<p class="cv-sub">${link(xp.url, escapeHtml(xp.org))}</p>` : ""}
            ${xp.about ? `<p class="cv-text">${escapeHtml(xp.about)}</p>` : ""}
            ${points(xp.points)}`
    );
  const experience = (cv.experience || []).map(role);
  const education = (cv.education || []).map(role);

  // Writing: articles published elsewhere (resume.md) plus this blog's tech posts
  const zhAttr = (lang) => (lang === "zh" ? ' lang="zh-Hant"' : "");
  const zhBadge = (lang) => (lang === "zh" ? '<span class="cv-badge">中文</span>' : "");
  const writing = [
    ...(cv.articles || []).map((ar) => ({
      date: ar.date instanceof Date ? ar.date : new Date(String(ar.date ?? "")),
      when: whenText(ar.date),
      lang: ar.lang,
      title: ar.title || "",
      url: ar.url,
      sub: ar.where || "",
      about: ar.about,
    })),
    ...posts
      .filter((p) => p.category === "tech")
      .map((p) => ({
        date: p.date,
        when: isValidDate(p.date) ? monthYear(p.date) : "",
        lang: p.lang,
        title: p.title,
        url: postHref(p, "."),
        sub: `This blog · ${p.minutes} min read`,
        about: p.summary,
      })),
  ]
    .sort((x, y) => (isValidDate(y.date) ? y.date : 0) - (isValidDate(x.date) ? x.date : 0))
    .map((w) =>
      entry(
        w.when,
        `<h3>${link(w.url, `<span${zhAttr(w.lang)}>${escapeHtml(w.title)}</span>`)}${zhBadge(w.lang)}</h3>
            ${w.sub ? `<p class="cv-sub">${escapeHtml(w.sub)}</p>` : ""}
            ${w.about ? `<p class="cv-text"${zhAttr(w.lang)}>${escapeHtml(w.about)}</p>` : ""}`
      )
    );

  const sections = [
    { id: "experience", label: "Experience", items: experience },
    { id: "projects", label: "Projects", items: projects },
    { id: "talks", label: "Talks", items: talks },
    { id: "writing", label: "Writing", items: writing },
    { id: "education", label: "Education", items: education },
  ].filter((s) => s.items.length);

  const ICONS = {
    github: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.4l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.6l5.24 6.93zm-1.29 19.5h2.04L6.49 3.24H4.3z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.94 4.3 18.7 19.6c-.24 1.08-.88 1.34-1.78.84l-4.93-3.63-2.38 2.29c-.26.26-.48.48-.99.48l.35-5.02 9.13-8.25c.4-.35-.09-.55-.61-.2L6.2 13.2l-4.86-1.52c-1.06-.33-1.08-1.06.22-1.57L20.55 2.8c.88-.32 1.65.2 1.39 1.5z"/></svg>',
    medium: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="6.8" cy="12" rx="6.8" ry="6.9" fill="currentColor"/><ellipse cx="17.6" cy="12" rx="3.4" ry="6.5" fill="currentColor"/><ellipse cx="22.6" cy="12" rx="1.2" ry="5.8" fill="currentColor"/></svg>',
    email: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 5h18v14H3zM3 6l9 7 9-7"/></svg>',
  };
  const links = (cv.links || [])
    .map((l) => `<li><a href="${escapeHtml(l.url)}"${ext(l.url)}>${ICONS[String(l.label).toLowerCase()] || ""}${escapeHtml(l.label)}</a></li>`)
    .join("");

  const content = `<header class="cv-head">
        <h1 class="cv-name">${escapeHtml(name)}</h1>
        ${cv.tagline ? `<p class="cv-tagline">${escapeHtml(cv.tagline)}</p>` : ""}
        ${cv.about ? `<p class="cv-about">${escapeHtml(cv.about)}</p>` : ""}
        ${links ? `<ul class="cv-links">${links}</ul>` : ""}
      </header>
      <nav class="cv-tabs" role="tablist" aria-label="Sections">
        ${sections.map((s) => `<button type="button" role="tab" id="tab-${s.id}" aria-controls="${s.id}" aria-selected="false">${s.label}<span class="count">${s.items.length}</span></button>`).join("\n        ")}
        <a class="cv-tab-link" href="pr-wall.html">OSS Contribution<span aria-hidden="true">→</span></a>
      </nav>
      ${sections
        .map(
          (s) => `<section class="cv-section" id="${s.id}" role="tabpanel" aria-labelledby="tab-${s.id}">
        <h2>${s.label}</h2>
        ${s.lede ? `<p class="cv-lede">${s.lede}</p>` : ""}
        <ol class="cv-list">
        ${s.items.join("\n        ")}
        </ol>
      </section>`
        )
        .join("\n      ")}`;

  sitemapPaths.push("resume.html");
  fs.writeFileSync(
    `${DIST_DIR}/resume.html`,
    fill(fs.readFileSync(`${TEMPLATE_DIR}/resume.html`, "utf-8"), {
      title: escapeHtml(`${name} · Resume`),
      description: escapeHtml(cv.tagline || `${name}: talks, writing, projects and open-source contributions.`),
      canonical: `${SITE_URL}/resume.html`,
      year: new Date().getUTCFullYear(),
      name: escapeHtml(name),
      content,
    })
  );
  fs.copyFileSync("resume.css", `${DIST_DIR}/resume.css`);
  console.log(`Built: resume.html (${sections.map((s) => `${s.items.length} ${s.id}`).join(", ")})`);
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
