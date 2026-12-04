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
const RECENT_PRS = 12;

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

function renderPage({ title, description, content, base, ogType = "website", nav = "", path = "" }) {
  return fill(baseTemplate, {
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
function writingRow(post, base, withCategory = true) {
  return `<li><time class="ym" datetime="${isoDate(post.date)}">${ymDate(post.date)}</time><a href="${postHref(post, base)}">${escapeHtml(post.title)}</a>${withCategory ? `<span class="cat">${escapeHtml(post.category)}</span>` : "<span></span>"}</li>`;
}

function relatedBlock(post, all, base) {
  const same = all.filter((p) => p !== post && p.category === post.category);
  const others = all.filter((p) => p !== post && p.category !== post.category);
  const picks = [...same, ...others].slice(0, RELATED_COUNT);
  if (picks.length === 0) return "";
  const items = picks
    .map(
      (p) => `<a href="${postHref(p, base)}">
        <time datetime="${isoDate(p.date)}">${longDate(p.date) || "undated"}</time>
        <span class="title">${escapeHtml(p.title)}</span>
      </a>`
    )
    .join("\n      ");
  return `<nav class="related" aria-label="Related posts">
    <p class="label-serif">More writing</p>
    <div class="items">
      ${items}
    </div>
  </nav>`;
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

function projectRows(list) {
  return list
    .map((pr) => {
      const started = new Date(pr.started);
      const updates = (pr.updates || [])
        .slice()
        .sort((a, b) => new Date(b.date) - new Date(a.date));
      const lastTouched = updates[0] ? new Date(updates[0].date) : null;
      const links = [
        pr.code ? `<a href="${escapeHtml(pr.code)}" target="_blank" rel="noopener noreferrer">Code</a>` : "",
        pr.url ? `<a href="${escapeHtml(pr.url)}" target="_blank" rel="noopener noreferrer">Visit</a>` : "",
      ]
        .filter(Boolean)
        .join("\n        ");
      const updateList = updates.length
        ? `<ul class="updates">
        ${updates
          .slice(0, 3)
          .map(
            (u) => `<li>
          <time datetime="${isoDate(new Date(u.date))}">${longDate(new Date(u.date))}</time>
          <span class="arrow" aria-hidden="true">&rarr;</span>
          <span class="note">${escapeHtml(u.note)}</span>
        </li>`
          )
          .join("\n        ")}
      </ul>`
        : "";
      const tags = (pr.tags || []).map((t) => `<span>${escapeHtml(t)}</span>`).join("\n        ");
      return `<article class="project-row">
  <div class="grid">
    <div class="col-4">
      <h3>${escapeHtml(pr.name)}</h3>
      <p class="meta"><span class="k">Started</span> <time datetime="${isoDate(started)}">${longDate(started)}</time></p>
      ${lastTouched ? `<p class="meta"><span class="k">Last touched</span> <time class="now" datetime="${isoDate(lastTouched)}">${longDate(lastTouched)}</time></p>` : ""}
      ${links ? `<div class="project-links">\n        ${links}\n      </div>` : ""}
    </div>
    <div class="col-5">
      <p class="desc">${escapeHtml(pr.description)}</p>
      ${updateList}
    </div>
    <div class="col-3">
      <div class="tags">
        ${tags}
      </div>
    </div>
  </div>
</article>`;
    })
    .join("\n");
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

function groupByRepo(prs) {
  const map = new Map();
  for (const pr of prs) {
    if (!map.has(pr.repo)) map.set(pr.repo, []);
    map.get(pr.repo).push(pr);
  }
  return [...map.entries()]
    .map(([repo, list]) => {
      list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const count = (s) => list.filter((p) => p.state === s).length;
      return { repo, list, merged: count("merged"), open: count("open"), closed: count("closed") };
    })
    .sort(
      (a, b) =>
        b.merged - a.merged ||
        b.list.length - a.list.length ||
        new Date(b.list[0].created_at) - new Date(a.list[0].created_at)
    );
}

function wallTiles(groups) {
  return groups
    .map((g) => {
      const [owner, name] = g.repo.split("/");
      const latest = g.list[0];
      const counts = [
        g.merged ? `<span class="merged">${g.merged} merged</span>` : "",
        g.open ? `${g.open} open` : "",
        g.closed ? `${g.closed} closed` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const href = `https://github.com/${g.repo}/pulls?q=${encodeURIComponent(`is:pr author:${GITHUB_USER}`)}`;
      return `<a class="tile" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
        <span class="owner">${escapeHtml(owner)}</span>
        <span class="name">${escapeHtml(name)}</span>
        <span class="counts">${counts}</span>
        <span class="latest">${escapeHtml(latest.title)}</span>
        <time datetime="${isoDate(new Date(latest.created_at))}">${shortDate(new Date(latest.created_at))}</time>
      </a>`;
    })
    .join("\n      ");
}

function prRows(prs) {
  return prs
    .map((pr) => {
      const date = new Date(pr.created_at);
      return `<article class="post-row pr-row">
  <div class="grid">
    <div class="col-2"><time datetime="${isoDate(date)}">${shortDate(date)}</time></div>
    <div class="col-8">
      <a href="${escapeHtml(pr.url)}" target="_blank" rel="noopener noreferrer"><h3>${escapeHtml(pr.title)}</h3></a>
      <p class="repo">${escapeHtml(pr.repo)} #${pr.number}</p>
    </div>
    <div class="col-2 md-right"><span class="state state-${pr.state}">${pr.state}</span></div>
  </div>
</article>`;
    })
    .join("\n");
}

function wallSection(title, blurb, inner, extraClass = "") {
  return `<section class="wall-section ${extraClass}">
    <div class="grid section-head">
      <div class="col-4"><h2>${title}</h2></div>
      <div class="col-8 side"><p>${blurb}</p></div>
    </div>
    ${inner}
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
const projects = fs.existsSync("projects.json") ? JSON.parse(fs.readFileSync("projects.json", "utf-8")) : [];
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
    date: `${formatLong(post.date)} · ${post.minutes} min read`,
    isoDate: isoDate(post.date),
    category: escapeHtml(post.category),
    content: post.html,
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
  });
}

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

// PR wall (projects + pull requests)
let prSummary = null;
{
  const loaded = await loadPullRequests();
  // Only open source work: PRs to repositories owned by someone else.
  const isOwn = (repo) => repo.split("/")[0].toLowerCase() === GITHUB_USER.toLowerCase();
  const prs = loaded.prs.filter((p) => !isOwn(p.repo));
  console.log(`PR wall: ${prs.length} open source pull requests (${loaded.source}, ${loaded.prs.length - prs.length} to own repos skipped)`);
  prs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const external = groupByRepo(prs);
  const count = (s) => prs.filter((p) => p.state === s).length;
  const repoCount = external.length;
  const prYears = prs.map((p) => new Date(p.created_at).getUTCFullYear()).filter(Number.isFinite);
  const since = prYears.length ? Math.min(...prYears) : new Date().getUTCFullYear();

  const sections = [
    projects.length
      ? wallSection("Projects", "Things I build and keep coming back to", projectRows(projects), "projects")
      : "",
    external.length
      ? wallSection(
          "Contributions",
          `Open source repositories I've sent pull requests to`,
          `<div class="wall">\n      ${wallTiles(external)}\n    </div>`
        )
      : "",
    prs.length ? wallSection("Recent", "The latest open source pull requests, newest first", prRows(prs.slice(0, RECENT_PRS)), "recent") : "",
  ].join("\n\n  ");

  prSummary = {
    total: prs.length,
    merged: count("merged"),
    repos: repoCount,
    top: external.slice(0, 3).map((g) => g.repo),
  };

  sitemapPaths.push("pr-wall.html");
  writePage("pr-wall.html", {
    title: `PR Wall | ${SITE_NAME}`,
    description: `${prs.length} open source pull requests across ${repoCount} repositories, plus the projects I build.`,
    content: fill(prWallTemplate, {
      summary: prs.length
        ? `${prs.length} open source pull requests to ${repoCount} repositories, ${since} - present`
        : "Projects and pull requests",
      merged: String(count("merged")),
      open: String(count("open")),
      closed: String(count("closed")),
      repos: String(repoCount),
      sections,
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
    <p class="meta">${formatLong(latest.date)} · ${latest.minutes} min read · ${escapeHtml(latest.category)}</p>
    <p class="excerpt">${escapeHtml(latest.description)}</p>
    <a class="label-serif" href="${postHref(latest, ".")}">Keep reading &rarr;</a>
  </section>`
    : "";
  const topics = [...new Set(posts.map((p) => p.category))]
    .sort()
    .map((c) => {
      const n = posts.filter((p) => p.category === c).length;
      return `<a class="text-link" href="categories/${escapeHtml(c)}.html">${escapeHtml(c)}</a> <span class="ym">${n}</span>`;
    })
    .join("\n      ");
  const openSource = prSummary && prSummary.total
    ? `<section>
    <h2 class="label-serif">Open source</h2>
    <p class="excerpt" style="margin:0">${prSummary.merged} merged pull requests to ${prSummary.repos} repositories, including ${prSummary.top.map((r) => `<a class="text-link" href="https://github.com/${escapeHtml(r)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.split("/")[1])}</a>`).join(", ")}.</p>
    <a class="label-serif more" href="pr-wall.html">PR Wall &rarr;</a>
  </section>`
    : "";

  writePage("index.html", {
    title: `${SITE_NAME} | Jeff Chung`,
    description: SITE_DESCRIPTION,
    content: fill(indexTemplate, {
      latest: latestHtml,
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
