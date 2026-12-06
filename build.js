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
const RECENT_ON_HOME = 8;
const RELATED_COUNT = 3;
const PAGE_SIZE = 20;

// PR wall: public pull requests authored by this GitHub user.
const GITHUB_USER = "jeffoodchain";
const PR_SNAPSHOT = "prs.json"; // committed fallback, refreshed with `pnpm prs`
const PR_CACHE = ".cache/prs.json"; // local cache so `pnpm dev` doesn't hit the API on every save
const PR_CACHE_TTL_MS = 30 * 60 * 1000;
// Notes: short Substack-style posts, one Markdown file each in notes/.
const NOTES_DIR = "notes";
const NOTES_ON_HOME = 3;
const AUTHOR = { name: "Jeff Chung", initials: "JC", avatar: "https://github.com/jeffoodchain.png?size=80" };

// Comments and reactions via giscus (GitHub Discussions). Comments stay off
// until categoryId is filled in; see docs/comments.md.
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

// 09.06.26 (lists)
function shortDate(date) {
  if (!isValidDate(date)) return "";
  return `${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}.${String(date.getUTCFullYear()).slice(-2)}`;
}

// "April 16, 2026" (home)
function formatLong(date) {
  if (!isValidDate(date)) return "Undated";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

// 09.06.2026 (post header)
function longDate(date) {
  if (!isValidDate(date)) return "";
  return `${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}.${date.getUTCFullYear()}`;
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

function renderPage({ title, description, content, base, ogType = "website", nav = "", path = "", crumb = null }) {
  return fill(baseTemplate, {
    crumb: crumb
      ? `<span class="sep">/</span><a class="crumb" href="${base}/${crumb.href}">${escapeHtml(crumb.label)}</a>`
      : "",
    title: escapeHtml(title),
    description: escapeHtml(description || SITE_DESCRIPTION),
    ogType,
    content,
    base,
    canonical: `${SITE_URL}/${path}`,
    year: String(new Date().getUTCFullYear()),
    navHome: nav === "home" ? "active" : "",
    navPrs: nav === "prs" ? "active" : "",
    navBlog: nav === "blog" ? "active" : "",
    navNotes: nav === "notes" ? "active" : "",
    navAbout: nav === "about" ? "active" : "",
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

function postHref(post, base) {
  return `${base}/posts/${post.category}/${post.slug}.html`;
}

// "2026 · 04", the date style of the writing list
function ymDate(date) {
  if (!isValidDate(date)) return "undated";
  return `${date.getUTCFullYear()} · ${pad(date.getUTCMonth() + 1)}`;
}

// One line in the writing list: "2026 · 04   Title   category"
function writingRow(post, base, withCategory = false) {
  return `<li><time class="ym" datetime="${isoDate(post.date)}">${ymDate(post.date)}</time><a href="${postHref(post, base)}">${escapeHtml(post.title)}</a>${withCategory ? `<span class="cat">${escapeHtml(post.category)}</span>` : ""}</li>`;
}

function relatedBlock(post, all, base) {
  const same = all.filter((p) => p !== post && p.category === post.category);
  const others = all.filter((p) => p !== post && p.category !== post.category);
  const picks = [...same, ...others].slice(0, RELATED_COUNT);
  if (picks.length === 0) return "";
  return `<nav class="related" aria-label="More writing">
    <h2 class="label-serif">You might also enjoy</h2>
    <ul class="ym-list">
      ${picks.map((p) => writingRow(p, base)).join("\n      ")}
    </ul>
  </nav>`;
}

// giscus comment thread for the current page (mapped by URL path)
function commentsBlock() {
  if (!COMMENTS.categoryId) return "";
  const a = (v) => escapeHtml(v);
  return `<section class="comments" id="comments">
    <h2 class="label-serif">Comments</h2>
    <div class="giscus-slot" data-repo="${a(COMMENTS.repo)}" data-repo-id="${a(COMMENTS.repoId)}" data-category="${a(COMMENTS.category)}" data-category-id="${a(COMMENTS.categoryId)}"></div>
    <div class="giscus"></div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
function shortDay(date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Taipei" });
}

function noteHref(note, base) {
  return `${base}/notes/${note.slug}.html`;
}

function noteCard(note, base, { permalink = true } = {}) {
  const href = noteHref(note, base);
  const quoted = note.quote
    ? `<a class="note-quote" href="${postHref(note.quote, base)}">
        <span class="q-title">${escapeHtml(note.quote.title)}</span>
        <span class="q-excerpt">${escapeHtml(note.quote.description)}</span>
        <span class="q-meta">foodchain · ${note.quote.minutes} minute read</span>
      </a>`
    : "";
  const when = `<time datetime="${note.date.toISOString()}" data-relative title="${escapeHtml(formatLong(note.date))}">${shortDay(note.date)}</time>`;
  const body = note.html.replace(/src="\.\.\/img\//g, `src="${base}/posts/img/`);
  const actions = [
    COMMENTS.categoryId ? `<a href="${href}#comments">Reply</a>` : "",
    permalink ? `<a href="${href}">Open</a>` : "",
  ].filter(Boolean);
  return `<article class="note" id="${escapeHtml(note.slug)}">
    <header class="note-head">
      <span class="avatar" aria-hidden="true">${AUTHOR.initials}<img src="${AUTHOR.avatar}" alt="" loading="lazy" onerror="this.remove()"></span>
      <span class="who">${escapeHtml(AUTHOR.name)}</span>
      <span class="dot">·</span>
      ${permalink ? `<a class="when" href="${href}">${when}</a>` : `<span class="when">${when}</span>`}
    </header>
    <div class="note-body prose">${body}</div>
    ${quoted}
    ${actions.length ? `<footer class="note-actions">${actions.join("")}</footer>` : ""}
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

// Row on a topic page: date, larger title, and the post's description.
function categoryRow(post, base) {
  return `<article class="post-row">
  <div class="grid">
    <div class="col-2"><time datetime="${isoDate(post.date)}">${shortDate(post.date) || "undated"}</time></div>
    <div class="col-8">
      <a href="${postHref(post, base)}"><h2>${escapeHtml(post.title)}</h2></a>
      <p class="summary">${escapeHtml(post.description)}</p>
    </div>
  </div>
</article>`;
}

function pageHref(n, base) {
  return n === 1 ? `${base}/blog.html` : `${base}/blog/${n}.html`;
}

function pagination(current, total, base) {
  if (total <= 1) return "";
  const links = [];
  const show = new Set([1, 2, 3, 4, 5, total, current - 1, current, current + 1]);
  let last = 0;
  for (let n = 1; n <= total; n++) {
    if (!show.has(n)) continue;
    if (n - last > 1) links.push('<span class="gap">...</span>');
    links.push(
      `<a href="${pageHref(n, base)}"${n === current ? ' class="current"' : ""}>${pad(n)}</a>`
    );
    last = n;
  }
  return `<nav class="pagination" aria-label="Pagination">
  <span>Page ${current} of ${total}</span>
  <div class="pages">${links.join("\n    ")}</div>
</nav>`;
}

function archiveYears(all, base) {
  const byYear = new Map();
  for (const p of all) {
    const y = isValidDate(p.date) ? String(p.date.getUTCFullYear()) : "undated";
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  let html = "";
  for (const [year, list] of byYear) {
    const items = list
      .map(
        (p) => `<li>
          <time datetime="${isoDate(p.date)}">${shortDate(p.date) || "—"}</time>
          <a href="${postHref(p, base)}">${escapeHtml(p.title)}</a>
        </li>`
      )
      .join("\n        ");
    html += `<section class="archive-year">
    <div class="grid">
      <div class="col-2">
        <h2>${year}</h2>
        <p class="n">${list.length} ${list.length === 1 ? "post" : "posts"}</p>
      </div>
      <div class="col-10">
        <ul>
        ${items}
        </ul>
      </div>
    </div>
  </section>\n`;
  }
  return html;
}

// ---------------------------------------------------------------------------
// PR wall data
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
const postTemplate = fs.readFileSync(`${TEMPLATE_DIR}/post.html`, "utf-8");
const indexTemplate = fs.readFileSync(`${TEMPLATE_DIR}/index.html`, "utf-8");
const blogTemplate = fs.readFileSync(`${TEMPLATE_DIR}/blog.html`, "utf-8");
const archiveTemplate = fs.readFileSync(`${TEMPLATE_DIR}/archive.html`, "utf-8");
const categoryTemplate = fs.readFileSync(`${TEMPLATE_DIR}/category.html`, "utf-8");
const prWallTemplate = fs.readFileSync(`${TEMPLATE_DIR}/pr-wall.html`, "utf-8");
const notesTemplate = fs.readFileSync(`${TEMPLATE_DIR}/notes.html`, "utf-8");
const noteTemplate = fs.readFileSync(`${TEMPLATE_DIR}/note.html`, "utf-8");
const sitemapPaths = [];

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

// Post pages
for (const post of posts) {
  const base = "../..";
  const distDir = path.join(DIST_DIR, "posts", post.category);
  fs.mkdirSync(distDir, { recursive: true });

  const postHtml = fill(postTemplate, {
    title: escapeHtml(post.title),
    date: formatLong(post.date),
    minutes: String(post.minutes),
    isoDate: isoDate(post.date),
    category: escapeHtml(post.category),
    content: post.html,
    comments: commentsBlock(),
    related: relatedBlock(post, posts, base),
    base,
  });

  const rel = `posts/${post.category}/${post.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${post.title} | ${SITE_NAME}`,
    description: post.description,
    content: postHtml,
    base,
    ogType: "article",
    nav: "blog",
    crumb: { label: "Writing", href: "blog.html" },
  });
}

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
    notes.push({ slug, date, html, quote, plain: excerpt(html, 200) || "Note" });
  }
  notes.sort((a, b) => b.date - a.date);
}

for (const note of notes) {
  const rel = `notes/${note.slug}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${note.plain.slice(0, 60)} | ${SITE_NAME} notes`,
    description: note.plain,
    content: fill(noteTemplate, { note: noteCard(note, "..", { permalink: false }), comments: commentsBlock(), base: ".." }),
    base: "..",
    ogType: "article",
    nav: "notes",
    crumb: { label: "Notes", href: "notes.html" },
  });
}

sitemapPaths.push("notes.html");
writePage("notes.html", {
  title: `Notes | ${SITE_NAME}`,
  description: "Short notes from Jeff Chung.",
  content: fill(notesTemplate, {
    notes: notes.length
      ? notes.map((n) => noteCard(n, ".")).join("\n    ")
      : `<p class="empty">No notes yet.</p>`,
    base: ".",
  }),
  base: ".",
  nav: "notes",
});
fs.writeFileSync(`${DIST_DIR}/notes.xml`, notesFeed(notes));

// Blog index (paginated)
const years = posts.filter((p) => isValidDate(p.date)).map((p) => p.date.getUTCFullYear());
const firstYear = years.length ? Math.min(...years) : new Date().getUTCFullYear();
const pageCount = Math.max(1, Math.ceil(posts.length / PAGE_SIZE));

for (let n = 1; n <= pageCount; n++) {
  const base = n === 1 ? "." : "..";
  const slice = posts.slice((n - 1) * PAGE_SIZE, n * PAGE_SIZE);
  const rel = n === 1 ? "blog.html" : `blog/${n}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: n === 1 ? `Writing | ${SITE_NAME}` : `Writing, page ${n} | ${SITE_NAME}`,
    description: "Notes about tech, thoughts about life, and things I am still figuring out.",
    content: fill(blogTemplate, {
      posts: slice.map((p) => writingRow(p, base)).join("\n    "),
      pagination: pagination(n, pageCount, base),
      postCount: String(posts.length),
      firstYear: String(firstYear),
      base,
    }),
    base,
    nav: "blog",
  });
}

// Topic (category) pages
const categories = [...new Set(posts.map((p) => p.category))].sort();
for (const cat of categories) {
  const list = posts.filter((p) => p.category === cat);
  const ys = list.filter((p) => isValidDate(p.date)).map((p) => p.date.getUTCFullYear());
  const span = ys.length
    ? Math.min(...ys) === Math.max(...ys)
      ? String(Math.min(...ys))
      : `${Math.min(...ys)}–${Math.max(...ys)}`
    : "";
  const name = cat.charAt(0).toUpperCase() + cat.slice(1);
  const rel = `categories/${cat}.html`;
  sitemapPaths.push(rel);
  writePage(rel, {
    title: `${name} | ${SITE_NAME}`,
    description: `${list.length} ${list.length === 1 ? "article" : "articles"} about ${cat}.`,
    content: fill(categoryTemplate, {
      name: escapeHtml(name),
      summary: `${list.length} ${list.length === 1 ? "article" : "articles"}${span ? ` spanning ${span}` : ""}`,
      posts: list.map((p) => categoryRow(p, "..")).join("\n"),
      base: "..",
    }),
    base: "..",
    nav: "blog",
  });
}

// Archive
const yearSet = new Set(years);
sitemapPaths.push("archive.html");
writePage("archive.html", {
  title: `Archive | ${SITE_NAME}`,
  description: `Every post on ${SITE_NAME}, grouped by year.`,
  content: fill(archiveTemplate, {
    postCount: String(posts.length),
    yearCount: String(yearSet.size || 1),
    yearWord: yearSet.size === 1 ? "year" : "years",
    topics: categories
      .map(
        (c) => `<li>
            <a href="categories/${escapeHtml(c)}.html">${escapeHtml(c.charAt(0).toUpperCase() + c.slice(1))}</a>
            <span>${posts.filter((p) => p.category === c).length} ${posts.filter((p) => p.category === c).length === 1 ? "post" : "posts"}</span>
          </li>`
      )
      .join("\n          "),
    years: archiveYears(posts, "."),
    base: ".",
  }),
  base: ".",
  nav: "blog",
});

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
  prSummary = { total, nameList, groups: groups.map((g) => ({ owner: g.org.owner, name: g.org.name, count: g.prs.length })) };

  sitemapPaths.push("pr-wall.html");
  writePage("pr-wall.html", {
    title: `PR Wall | ${SITE_NAME}`,
    description: `${total} merged pull requests to ${nameList}.`,
    content: fill(prWallTemplate, {
      summary: total ? `${total} merged pull requests to ${escapeHtml(nameList)}.` : "No merged pull requests to show yet.",
      jump: groups
        .map((g) => `<a class="text-link" href="#${escapeHtml(g.org.owner.toLowerCase())}">${escapeHtml(g.org.name)}</a> <span class="n">${g.prs.length}</span>`)
        .join("\n        "),
      sections: groups.map((g) => orgSection(g.org, g.prs)).join("\n\n  "),
      githubUser: GITHUB_USER,
      base: ".",
    }),
    base: ".",
    nav: "prs",
  });
}

// Home
sitemapPaths.unshift("");
{
  const latest = posts[0];
  const latestHtml = latest
    ? `<section class="latest">
    <h2 class="label-serif">Latest</h2>
    <a class="title" href="${postHref(latest, ".")}">${escapeHtml(latest.title)}</a>
    <p class="meta">${formatLong(latest.date)} · ${latest.minutes} minute read</p>
    <p class="excerpt">${escapeHtml(latest.description)} <a class="keep" href="${postHref(latest, ".")}">Keep reading &rarr;</a></p>
  </section>`
    : "";
  const notesHtml = notes.length
    ? `<section class="home-notes">
    <h2 class="label-serif">Notes</h2>
    ${notes.slice(0, NOTES_ON_HOME).map((n) => noteCard(n, ".")).join("\n    ")}
    <a class="label-serif more" href="notes.html">All notes &rarr;</a>
  </section>`
    : "";
  const topics = [...new Set(posts.map((p) => p.category))]
    .sort()
    .map((c) => `<a class="text-link" href="categories/${escapeHtml(c)}.html">${escapeHtml(c)}</a>`)
    .join(", ");
  const openSource = prSummary && prSummary.total
    ? `<section>
    <h2 class="label-serif">Open source</h2>
    <p class="excerpt" style="margin:0">${prSummary.total} merged pull requests to ${prSummary.groups
      .map((g) => `<a class="text-link" href="pr-wall.html#${escapeHtml(g.owner.toLowerCase())}">${escapeHtml(g.name)}</a>`)
      .join(", ")
      .replace(/, ([^,]*)$/, " and $1")}.</p>
    <a class="label-serif more" href="pr-wall.html">PR Wall &rarr;</a>
  </section>`
    : "";

  writePage("index.html", {
    title: `${SITE_NAME} | Jeff Chung`,
    description: SITE_DESCRIPTION,
    content: fill(indexTemplate, {
      latest: latestHtml,
      notes: notesHtml,
      recentPosts: posts
        .slice(latest ? 1 : 0, RECENT_ON_HOME + 1)
        .map((p) => writingRow(p, "."))
        .join("\n      "),
      topics,
      openSource,
      base: ".",
    }),
    base: ".",
    nav: "home",
  });
}

// Static pages
for (const page of ["about", "favourites"]) {
  const file = `${TEMPLATE_DIR}/${page}.html`;
  if (!fs.existsSync(file)) continue;
  const label = page.charAt(0).toUpperCase() + page.slice(1);
  sitemapPaths.push(`${page}.html`);
  writePage(`${page}.html`, {
    title: `${label} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    content: fill(fs.readFileSync(file, "utf-8"), { base: "." }),
    base: ".",
    nav: page,
  });
}

// Writing guide (not linked from the nav, not in the sitemap)
if (fs.existsSync("docs/writing-guide.md")) {
  const { attributes, body } = fm(fs.readFileSync("docs/writing-guide.md", "utf-8"));
  writePage("guide.html", {
    title: `${attributes.title || "Writing guide"} | ${SITE_NAME}`,
    description: "Formatting examples for foodchain posts.",
    content: `<article class="wrap">
  <header class="page-head post-head">
    <a class="label-serif back" href="./blog.html">&#8598; Writing</a>
    <h1>${escapeHtml(attributes.title || "Writing guide")}</h1>
  </header>
  <div class="post-body grid"><div class="col-8"><div class="prose">${renderMarkdown(body)}</div></div></div>
</article>`,
    base: ".",
  });
}

// Feed + static assets
fs.writeFileSync(`${DIST_DIR}/feed.xml`, rssFeed(posts));
fs.writeFileSync(`${DIST_DIR}/sitemap.xml`, sitemap(sitemapPaths));
fs.writeFileSync(`${DIST_DIR}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
fs.copyFileSync("styles.css", `${DIST_DIR}/styles.css`);
fs.copyFileSync("favicon.svg", `${DIST_DIR}/favicon.svg`);
copyDir(path.join(POSTS_DIR, "img"), path.join(DIST_DIR, "posts", "img"));
if (fs.existsSync("CNAME")) fs.copyFileSync("CNAME", `${DIST_DIR}/CNAME`);
console.log("Built: feed.xml, sitemap.xml, robots.txt; copied styles.css, favicon.svg, posts/img, CNAME");

console.log("\nBuild complete!");
