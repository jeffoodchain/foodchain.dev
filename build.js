import fs from "fs";
import path from "path";
import fm from "front-matter";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import katex from "@traptitech/markdown-it-katex";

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
const RECENT_ON_HOME = 5;
const RELATED_COUNT = 3;

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------
const md = new MarkdownIt({ html: true, linkify: true }).use(katex);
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
  return html;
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
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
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

function renderPage({ title, description, content, base, ogType = "website", nav = "" }) {
  return fill(baseTemplate, {
    title: escapeHtml(title),
    description: escapeHtml(description || SITE_DESCRIPTION),
    ogType,
    content,
    base,
    year: String(new Date().getUTCFullYear()),
    navHome: nav === "home" ? "active" : "",
    navBlog: nav === "blog" ? "active" : "",
    navFavourites: nav === "favourites" ? "active" : "",
    navAbout: nav === "about" ? "active" : "",
  });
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

// One row in a post list. `withCategory` adds the right-hand category column
// (blog page); without it the title spans the remaining width (home page).
function postRow(post, base, withCategory) {
  const title = escapeHtml(post.title);
  const date = `<time datetime="${isoDate(post.date)}">${shortDate(post.date) || "undated"}</time>`;
  if (withCategory) {
    return `<article class="post-row">
  <div class="grid">
    <div class="col-2">${date}</div>
    <div class="col-8"><a href="${postHref(post, base)}"><h2>${title}</h2></a></div>
    <div class="col-2 md-right"><span class="cat">${escapeHtml(post.category)}</span></div>
  </div>
</article>`;
  }
  return `<article class="post-row">
  <div class="grid">
    <div class="col-2">${date}</div>
    <div class="col-10"><a href="${postHref(post, base)}"><h3>${title}</h3></a></div>
  </div>
</article>`;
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
    <p class="muted-label">Related Posts</p>
    <div class="items">
      ${items}
    </div>
  </nav>`;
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
    date: longDate(post.date) || "undated",
    isoDate: isoDate(post.date),
    category: escapeHtml(post.category),
    content: post.html,
    related: relatedBlock(post, posts, base),
    base,
  });

  fs.writeFileSync(
    `${distDir}/${post.slug}.html`,
    renderPage({
      title: `${post.title} | ${SITE_NAME}`,
      description: post.description,
      content: postHtml,
      base,
      ogType: "article",
      nav: "blog",
    })
  );
  console.log(`Built: posts/${post.category}/${post.slug}.html`);
}

// Blog index
const years = posts.filter((p) => isValidDate(p.date)).map((p) => p.date.getUTCFullYear());
const firstYear = years.length ? Math.min(...years) : new Date().getUTCFullYear();

fs.writeFileSync(
  `${DIST_DIR}/blog.html`,
  renderPage({
    title: `Blog | ${SITE_NAME}`,
    description: "Notes about tech, thoughts about life, and things I am still figuring out.",
    content: fill(blogTemplate, {
      posts: posts.map((p) => postRow(p, ".", true)).join("\n"),
      postCount: String(posts.length),
      firstYear: String(firstYear),
      base: ".",
    }),
    base: ".",
    nav: "blog",
  })
);
console.log("Built: blog.html");

// Home
fs.writeFileSync(
  `${DIST_DIR}/index.html`,
  renderPage({
    title: `${SITE_NAME} | Jeff Chung`,
    description: SITE_DESCRIPTION,
    content: fill(indexTemplate, {
      recentPosts: posts
        .slice(0, RECENT_ON_HOME)
        .map((p) => postRow(p, ".", false))
        .join("\n"),
      base: ".",
    }),
    base: ".",
    nav: "home",
  })
);
console.log("Built: index.html");

// Static pages
for (const page of ["about", "favourites"]) {
  const file = `${TEMPLATE_DIR}/${page}.html`;
  if (!fs.existsSync(file)) continue;
  const label = page.charAt(0).toUpperCase() + page.slice(1);
  fs.writeFileSync(
    `${DIST_DIR}/${page}.html`,
    renderPage({
      title: `${label} | ${SITE_NAME}`,
      description: SITE_DESCRIPTION,
      content: fill(fs.readFileSync(file, "utf-8"), { base: "." }),
      base: ".",
      nav: page,
    })
  );
  console.log(`Built: ${page}.html`);
}

// Feed + static assets
fs.writeFileSync(`${DIST_DIR}/feed.xml`, rssFeed(posts));
fs.copyFileSync("styles.css", `${DIST_DIR}/styles.css`);
copyDir(path.join(POSTS_DIR, "img"), path.join(DIST_DIR, "posts", "img"));
if (fs.existsSync("CNAME")) fs.copyFileSync("CNAME", `${DIST_DIR}/CNAME`);
console.log("Built: feed.xml; copied styles.css, posts/img, CNAME");

console.log("\nBuild complete!");
