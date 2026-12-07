// Link previews for bookmark cards: fetch a page and read its title,
// description, image and icon from the Open Graph / Twitter / HTML tags.
// Used by build.js, which keeps the results in .cache/link-previews.json.

const UA = "Mozilla/5.0 (compatible; foodchain-link-preview/1.0; +https://foodchain.dev)";
const MAX_BYTES = 600_000;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+|#39);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return out;
}

function absolute(url, base) {
  if (!url) return "";
  try {
    const u = new URL(url, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
}

export function parsePreview(html, pageUrl) {
  const head = html.slice(0, MAX_BYTES);
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || "").toLowerCase();
    if (key && a.content && !(key in meta)) meta[key] = decode(a.content);
  }
  let icon = "";
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || "").toLowerCase().split(/\s+/);
    if (a.href && (rel.includes("icon") || rel.includes("apple-touch-icon"))) {
      icon = absolute(decode(a.href), pageUrl);
      if (rel.includes("icon")) break;
    }
  }
  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  return {
    title: meta["og:title"] || meta["twitter:title"] || (titleTag ? decode(titleTag[1]) : "") || "",
    description: meta["og:description"] || meta["twitter:description"] || meta.description || "",
    image: absolute(meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || "", pageUrl),
    site: meta["og:site_name"] || host,
    icon: icon || absolute("/favicon.ico", pageUrl),
  };
}

export async function fetchPreview(url, { timeout = 8000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!/html/i.test(res.headers.get("content-type") || "")) throw new Error("not an HTML page");
    const html = await res.text();
    return { ...parsePreview(html, res.url || url), fetched: new Date().toISOString().slice(0, 10) };
  } finally {
    clearTimeout(timer);
  }
}
