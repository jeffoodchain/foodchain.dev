// Rendering shared by build.js and the editor (editor/editor.js).
//
// Everything here is plain JavaScript with no Node imports, so the editor's
// live preview runs exactly the code that builds the published pages: the
// same markdown-it setup, highlight.js, KaTeX, margin notes, mentions and
// the post sheet. Change rendering here, not in a copy.

// markdown-it's own escapeHtml, for the helpers outside createRenderer
const HTML_ESCAPE_RE = /[&<>"]/g;
const HTML_REPLACEMENTS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export function escapeHtml(str) {
  return String(str).replace(HTML_ESCAPE_RE, (ch) => HTML_REPLACEMENTS[ch]);
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------
// The libraries are passed in so the same code runs in Node (build.js) and in
// the browser (the editor's live preview, bundled by esbuild).
export function createRenderer({ MarkdownIt, hljs, katex, mark }) {
  // Math: $inline$ and $$display$$ are rendered to HTML by KaTeX at build time.
  // A typo shows as red source text instead of stopping the build.
  const md = new MarkdownIt({ html: true, linkify: true })
    .use(katex, { throwOnError: false, errorColor: "#af3029" })
    .use(mark);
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


  return { md, escapeHtml, renderMarkdown };
}

export function readingMinutes(html) {
  const text = html.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ");
  const words = (text.match(/[A-Za-z0-9\u00C0-\u024F']+/g) || []).length;
  const cjk = (text.match(/[\u3400-\u9FFF]/g) || []).length;
  return Math.max(1, Math.round(words / 230 + cjk / 500));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function isValidDate(d) {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

export function pad(n) {
  return String(n).padStart(2, "0");
}

// "April 16, 2026" (home)
export function formatLong(date) {
  if (!isValidDate(date)) return "Undated";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export function isoDate(date) {
  return isValidDate(date) ? date.toISOString().slice(0, 10) : "";
}

export function slugify(filename) {
  return filename.replace(/\.md$/, "");
}

// Plain text from the start of some HTML. prose: only the running text, without
// pictures, quotes and margin notes (for previews of a post).
export function excerpt(html, max = 160, { prose = false } = {}) {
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
export const LANGS = [
  { key: "zh", label: "中文", html: "zh-Hant" },
  { key: "en", label: "English", html: "en" },
];
export function detectLang(attr, html) {
  const a = String(attr || "").toLowerCase();
  if (a.startsWith("zh")) return "zh";
  if (a.startsWith("en")) return "en";
  const text = html.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ");
  const han = (text.match(/[㐀-鿿豈-﫿]/g) || []).length;
  const words = (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
  return han > 0 && han >= words ? "zh" : "en";
}
export const htmlLang = (lang) => (LANGS.find((l) => l.key === lang) || LANGS[1]).html;


// Chinese dates in the byline: 二〇二六年十二月七日
export const ZH_DIGITS = "〇一二三四五六七八九";
export function zhNumber(n) {
  if (n < 10) return ZH_DIGITS[n];
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? ZH_DIGITS[tens] : ""}十${n % 10 ? ZH_DIGITS[n % 10] : ""}`;
}
export function zhDate(date) {
  if (!isValidDate(date)) return "";
  const year = String(date.getUTCFullYear()).replace(/\d/g, (d) => ZH_DIGITS[d]);
  return `${year}年${zhNumber(date.getUTCMonth() + 1)}月${zhNumber(date.getUTCDate())}日`;
}

// ---------------------------------------------------------------------------
// The site's own words in English and Chinese. Both are written into the
// page and html[data-ui] shows one (the 中 / EN button, kept in
// localStorage). Posts and notes themselves are not translated.
// ---------------------------------------------------------------------------
export function t(en, zh) {
  return `<span class="ui-en">${en}</span><span class="ui-zh" lang="zh-Hant">${zh}</span>`;
}
export const CATEGORY_ZH = { tech: "技術", life: "生活" };
export const catLabel = (c) => t(escapeHtml(c), escapeHtml(CATEGORY_ZH[c] || c));
export const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// 2026年4月16日, or 4月16日 without the year
export function zhDay(date, withYear = true) {
  if (!isValidDate(date)) return "未註明日期";
  return `${withYear ? `${date.getUTCFullYear()}年` : ""}${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}


// A sheet of ruled paper. The head is a newspaper story's: a red kicker,
// the headline, a standfirst (dek) and a byline between two hairlines.
export function sheet({ meta = "", kicker = "", title, dek = "", byline = "", body, after = "", cls = "", toc = "", lang = "" }) {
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
export function tocBlock(html) {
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

// Notes are dated in Taipei time
export const TPE = "Asia/Taipei";
export function tpeParts(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TPE, year: "numeric", month: "long", day: "numeric", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return { ...parts, key: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// The same day in Chinese: { year, month, day, weekday: "星期一" }
export function tpeZh(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("zh-TW", { timeZone: TPE, year: "numeric", month: "numeric", day: "numeric", weekday: "long" })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
}

export function noteTime(date) {
  const p = tpeParts(date);
  return `${p.month.slice(0, 3)} ${p.day}, ${p.year} ${p.time}`;
}

export function postHref(post, base) {
  return `${base}/posts/${post.category}/${post.slug}.html`;
}

// The post a note links to (`post: tech/slug`), as a small card under the note
export function linkedPost(post, base) {
  return `<a class="log-linked" href="${postHref(post, base)}"${post.lang === "zh" ? ' lang="zh-Hant"' : ""}>
              <span class="ll-label"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 15 15 9" /><path d="M11 6.5 13 4.5a4 4 0 0 1 5.5 5.5l-2 2" /><path d="M13 17.5 11 19.5A4 4 0 0 1 5.5 14l2-2" /></svg>${t("Linked post", "連結的文章")}</span>
              <span class="ll-title">${escapeHtml(post.title)}</span>
              <span class="ll-excerpt">${escapeHtml(post.description)}</span>
            </a>`;
}

// Byline of a post page: author, date and reading time, between two hairlines
export function postByline(post, siteName) {
  const sep = '<span class="sep">·</span><wbr>'; // <wbr>: the line may break after a dot
  return post.lang === "zh"
    ? `<span class="part">文／鍾富全</span>${sep}<time class="part" datetime="${isoDate(post.date)}">${zhDate(post.date)}</time>${sep}<span class="part">閱讀約 ${post.minutes} 分鐘</span>`
    : `<span class="part">By ${siteName}</span>${sep}<time class="part" datetime="${isoDate(post.date)}">${formatLong(post.date)}</time>${sep}<span class="part">${post.minutes} min read</span>`;
}

// ---------------------------------------------------------------------------
// Mentions and link cards, like Notion
//   @slug, @category/slug, or a bare link to one of my posts inside a
//   sentence  -> a mention: the post's title, with a preview card on hover
//   a link alone on its own line -> a bookmark card. My posts: built from
//   the post. Other sites: title, description, image and icon read from the
//   page at build time (previews).
//   A bare link to another site inside a sentence -> its icon and title.
// Links to my own pages are written as %%BASE%%/..., filled in per page.
// posts: [{ category, slug, title, description, date, minutes, lang }]
// ---------------------------------------------------------------------------
export const OWN_SITE = /^https?:\/\/(?:www\.)?foodchain\.dev(?=\/|$)/i;

export function atBase(html, base) {
  return html.replace(/%%BASE%%/g, base);
}

export function ownPost(posts, href) {
  const m = String(href)
    .replace(OWN_SITE, "")
    .match(/^\/?posts\/([\w-]+)\/([\w.-]+?)(?:\.html)?\/?(?:[?#].*)?$/);
  return m ? posts.find((p) => p.category === m[1] && p.slug === m[2]) || null : null;
}

export function postByMention(posts, ref) {
  if (ref.includes("/")) {
    const [c, s] = ref.split("/");
    return posts.find((p) => p.category === c && p.slug === s) || null;
  }
  const hits = posts.filter((p) => p.slug === ref);
  return hits.length === 1 ? hits[0] : null;
}

export const decodeAttr = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export const isExternal = (href) => /^https?:\/\//i.test(href) && !OWN_SITE.test(href);
export const hostOf = (href) => new URL(href).hostname.replace(/^www\./, "");
export function shortUrl(href) {
  const u = new URL(href);
  const rest = (u.pathname + u.search).replace(/\/$/, "");
  const s = u.hostname.replace(/^www\./, "") + rest;
  return s.length > 48 ? `${s.slice(0, 47)}…` : s;
}
// bare link: the text is the URL itself (linkify, or <url>)
export function isBare(href, text) {
  const t = decodeAttr(text).trim().replace(/\/$/, "");
  const h = href.replace(/\/$/, "");
  return t === h || `http://${t}` === h || `https://${t}` === h;
}

const zhAttr = (p) => (p.lang === "zh" ? ' lang="zh-Hant"' : "");
const postDateText = (p) => (p.lang === "zh" ? `${zhDate(p.date)} · ${p.minutes} 分鐘` : `${formatLong(p.date)} · ${p.minutes} min read`);
export const PAGE_ICON = '<svg class="mention-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>';
const favicon = (src, cls) =>
  src ? `<img class="${cls}" src="${escapeHtml(src)}" alt="" width="16" height="16" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : "";

export function postMention(p) {
  return `<a class="mention" href="%%BASE%%/posts/${p.category}/${p.slug}.html"${zhAttr(p)}>${PAGE_ICON}<span class="mention-title">${escapeHtml(p.title)}</span><span class="mention-card" aria-hidden="true"><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.category)} · ${postDateText(p)}</small>${p.description ? `<i>${escapeHtml(p.description)}</i>` : ""}</span></a>`;
}

export function postBookmark(p, siteName) {
  return `<a class="bookmark own" href="%%BASE%%/posts/${p.category}/${p.slug}.html"${zhAttr(p)}><span class="bm-text"><span class="bm-kicker">${siteName} · ${escapeHtml(p.category)}</span><span class="bm-title">${escapeHtml(p.title)}</span>${p.description ? `<span class="bm-desc">${escapeHtml(p.description)}</span>` : ""}<span class="bm-url">${postDateText(p)}</span></span></a>`;
}

export function linkMention(href, pv) {
  const title = pv && pv.title ? (pv.title.length > 70 ? `${pv.title.slice(0, 69)}…` : pv.title) : shortUrl(href);
  return `<a class="mention ext" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(href)}">${favicon(pv && pv.icon, "mention-favicon")}<span class="mention-title">${escapeHtml(title)}</span></a>`;
}

export function linkBookmark(href, pv, text) {
  const title = (pv && pv.title) || (isBare(href, text) ? hostOf(href) : decodeAttr(text.replace(/<[^>]+>/g, "")));
  return `<a class="bookmark" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span class="bm-text"><span class="bm-title">${escapeHtml(title)}</span>${pv && pv.description ? `<span class="bm-desc">${escapeHtml(pv.description)}</span>` : ""}<span class="bm-url">${favicon(pv && pv.icon, "bm-favicon")}${escapeHtml(shortUrl(href))}</span></span>${pv && pv.image ? `<span class="bm-image"><img src="${escapeHtml(pv.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()" /></span>` : ""}</a>`;
}

// links as markdown-it writes them (external ones open in a new tab)
const A_OPEN = '<a href="([^"]+)"(?: target="_blank" rel="noopener noreferrer")?>';
// (the text may hold tags such as <em>, but not another link)
const BOOKMARK_RE = new RegExp(`<p>\\s*${A_OPEN}((?:(?!<\\/?a\\b)[\\s\\S])*?)<\\/a>\\s*<\\/p>`, "g");
const INLINE_RE = new RegExp(`${A_OPEN}([^<]*)<\\/a>`, "g");

// External URLs that need a preview: bookmarks, and bare inline links
export function externalLinks(html) {
  const urls = new Set();
  for (const m of html.matchAll(BOOKMARK_RE)) if (isExternal(decodeAttr(m[1]))) urls.add(decodeAttr(m[1]));
  for (const m of html.matchAll(INLINE_RE)) if (isExternal(decodeAttr(m[1])) && isBare(decodeAttr(m[1]), m[2])) urls.add(decodeAttr(m[1]));
  return urls;
}

// Turn links and @mentions into mentions and cards; returns the new HTML and
// the posts it mentions (so those posts can list the note as a backlink).
export function enrich(html, { posts, previews = {}, siteName }) {
  const mentioned = new Set();
  html = html.replace(BOOKMARK_RE, (whole, rawHref, text) => {
    const href = decodeAttr(rawHref);
    const p = ownPost(posts, href);
    if (p) {
      mentioned.add(p);
      return postBookmark(p, siteName);
    }
    return isExternal(href) ? linkBookmark(href, previews[href], text) : whole;
  });
  html = html.replace(INLINE_RE, (whole, rawHref, text) => {
    const href = decodeAttr(rawHref);
    if (!isBare(href, text)) return whole;
    const p = ownPost(posts, href);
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
        const p = postByMention(posts, ref);
        if (!p) return whole;
        mentioned.add(p);
        return pre + postMention(p);
      });
    })
    .join("");
  return { html, mentioned };
}
