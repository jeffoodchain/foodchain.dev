// The editor at /editor/: write a post or a note, see it exactly as the site
// will show it, and publish it by committing to the repository.
//
// The preview runs lib/render.js, the same code build.js uses, with the same
// markdown-it, highlight.js and KaTeX versions (esbuild bundles them from
// node_modules when the site is built). Publishing goes through GitHub's API
// with a fine-grained token that stays in this browser.
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import katex from "@traptitech/markdown-it-katex";
import mark from "markdown-it-mark";
import fm from "front-matter";
import {
  createRenderer, enrich, atBase, sheet, tocBlock, catLabel, postByline, readingMinutes, detectLang, htmlLang,
  t, tpeParts, tpeZh, linkedPost, escapeHtml,
} from "../lib/render.js";
import { GitHub, fileToBase64 } from "./github.js";
import { frontMatter, ymd, taipeiNow, slugFromTitle } from "./frontmatter.js";

const { renderMarkdown } = createRenderer({ MarkdownIt, hljs, katex, mark });

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const TOKEN_KEY = "editor:github-token";
const DRAFT_KEY = "editor:draft";
const POST_KEYS = ["title", "date", "category", "lang", "description"];
const NOTE_KEYS = ["date", "post"];

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let site = { repo: "jeffoodchain/foodchain.dev", branch: "main", siteUrl: "https://foodchain.dev", siteName: "Fu-Chuan Chung", posts: [], previews: {} };
const state = {
  mode: "post",
  // the file opened from GitHub: { path, sha, extra: {key: value}, dateRaw }
  opened: null,
  slugTouched: false,
  // pictures pasted or picked, not yet in the repository: name -> { file, url, uploaded }
  images: new Map(),
};

// the text as last opened or published, to tell whether there is unpublished work
let publishedBody = "";

const fields = {
  title: $("#f-title"),
  category: $("#f-category"),
  slug: $("#f-slug"),
  date: $("#f-date"),
  lang: $("#f-lang"),
  description: $("#f-description"),
  post: $("#f-post"),
};
const body = $("#body");
const frame = $("#preview");

// ---------------------------------------------------------------------------
// Token (sessionStorage, or localStorage when "remember" is ticked)
// ---------------------------------------------------------------------------
function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
  } catch (_) {
    return "";
  }
}
function setToken(token, remember) {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  refreshAccount();
}
const github = () => new GitHub({ token: getToken(), repo: site.repo, branch: site.branch });

let account = "";
async function refreshAccount() {
  const btn = $("#btn-account");
  if (!getToken()) {
    account = "";
    btn.textContent = "Connect GitHub";
    btn.classList.remove("connected");
    return;
  }
  btn.textContent = "GitHub…";
  try {
    const me = await github().user();
    account = me.login;
    btn.textContent = `@${me.login}`;
    btn.classList.add("connected");
  } catch (err) {
    account = "";
    btn.textContent = "Token not working";
    btn.classList.remove("connected");
  }
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------
function isCategory(c) {
  return /^[a-z0-9][a-z0-9-]*$/.test(c) && c !== "img";
}
function isSlug(s) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s) && !s.endsWith(".md");
}

function postPath() {
  const c = fields.category.value.trim();
  const s = fields.slug.value.trim();
  return isCategory(c) && isSlug(s) ? `posts/${c}/${s}.md` : "";
}

function noteSlugNow() {
  const { day, time } = taipeiNow();
  return `${day}-${time.replace(":", "")}`;
}

function showPaths() {
  const pp = postPath();
  $("#post-path").textContent = pp
    ? `${pp}${state.opened && state.opened.path !== pp ? `  (moved from ${state.opened.path})` : ""}`
    : "Pick a category and a file name (letters, numbers, - and _).";
  $("#note-path").textContent = state.opened
    ? state.opened.path
    : `notes/${noteSlugNow()}.md (the time you publish, Taipei)`;
  $("#file-label").textContent = state.opened ? state.opened.path : state.mode === "post" ? "New post" : "New note";
}

function setMode(mode) {
  state.mode = mode;
  for (const b of $$("[data-mode]")) {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    b.disabled = !!state.opened && b.dataset.mode !== mode;
  }
  $("#meta-post").hidden = mode !== "post";
  $("#meta-note").hidden = mode !== "note";
  showPaths();
  schedule();
}

function todayTaipei() {
  return taipeiNow().day;
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------
function frameDoc() {
  try {
    return frame.contentDocument;
  } catch (_) {
    return null;
  }
}

// Pictures: posts write `img/x.png` (posts/img/x.png). Not yet published ones
// are shown from memory.
function fixImages(html) {
  return html.replace(/src="\.\.\/img\/([^"]+)"/g, (whole, name) => {
    const img = state.images.get(decodeURIComponent(name.replace(/&amp;/g, "&")));
    return img ? `src="${img.url}"` : `src="../posts/img/${name}"`;
  });
}

function sitePosts() {
  return site.posts;
}

function renderPost(text) {
  const raw = renderMarkdown(text);
  const lang = detectLang(fields.lang.value, raw);
  const minutes = readingMinutes(raw);
  const html = enrich(raw, { posts: sitePosts(), previews: site.previews, siteName: site.siteName }).html;
  const base = "..";
  const category = fields.category.value.trim() || "tech";
  const date = new Date(fields.date.value || todayTaipei());
  const kicker = `<a href="${base}/categories/${escapeHtml(category)}.html">${catLabel(category)}</a>`;
  const summary = fields.description.value.trim();
  const content = sheet({
    kicker,
    title: escapeHtml(fields.title.value.trim() || "Untitled"),
    dek: summary ? escapeHtml(summary) : "",
    byline: postByline({ date, minutes, lang }, site.siteName),
    toc: tocBlock(html),
    body: fixImages(atBase(html, base)),
    lang,
    cls: "post",
  });
  return { content, lang, layout: "read", words: minutes };
}

function noteDate() {
  if (state.opened && state.opened.date) return state.opened.date;
  return new Date();
}

function renderNote(text) {
  const raw = renderMarkdown(text);
  const lang = detectLang("", raw);
  const html = enrich(raw, { posts: sitePosts(), previews: site.previews, siteName: site.siteName }).html;
  const base = "..";
  const date = noteDate();
  const p = tpeParts(date);
  const z = tpeZh(date);
  const key = fields.post.value.trim().replace(/^posts\//, "").replace(/\.(md|html)$/, "");
  const quote = key ? sitePosts().find((x) => `${x.category}/${x.slug}` === key) : null;
  // the same markup as a note on notes.html (build.js: noteDays / noteEntry)
  const content = `<div class="card-page">
          <div class="log">
            <section class="log-day">
          <h2 class="log-date"><span class="ld-num">${p.day}</span><span class="ld-rest"><span>${t(`${p.month} ${p.year}`, `${z.year}年${z.month}月`)}</span><small>${t(p.weekday, z.weekday)}</small></span></h2>
          <article class="log-entry">
          <a class="log-time" href="#"><time datetime="${date.toISOString()}">${p.time}</time></a>
          <div class="log-main">
            <div class="log-body"${lang === "zh" ? ' lang="zh-Hant"' : ""}>
              ${fixImages(atBase(html, base))}
            </div>
            ${quote ? linkedPost(quote, base) : ""}
          </div>
        </article>
        </section>
          </div>
        </div>`;
  return { content, lang, layout: "single", words: readingMinutes(raw), unknownPost: key && !quote ? key : "" };
}

let timer = 0;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(render, 120);
  saveDraftSoon();
}

function render() {
  const doc = frameDoc();
  const target = doc && doc.querySelector("#detail .content");
  if (!target) return;
  try {
    const out = state.mode === "post" ? renderPost(body.value) : renderNote(body.value);
    doc.documentElement.lang = htmlLang(out.lang);
    doc.getElementById("shell").setAttribute("data-layout", out.layout);
    target.innerHTML = out.content;
    const bar = doc.querySelector(".crumb-page");
    if (bar) bar.innerHTML = state.mode === "post" ? t("Writing", "文章") : t("Notes", "筆記");
    setStatus(out.unknownPost ? `No post called ${out.unknownPost}` : `${out.words} min read`, !!out.unknownPost);
  } catch (err) {
    setStatus(`Preview error: ${err.message}`, true);
  }
}

// The site's colours and interface language, as the site itself would pick them
// (the preview runs no scripts of its own)
function themeFrame() {
  const doc = frameDoc();
  if (!doc) return;
  let p = null;
  let ui = null;
  try {
    p = localStorage.getItem("palette");
    ui = localStorage.getItem("ui");
  } catch (_) {}
  if (p !== "mist" && p !== "night") p = matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "mist";
  if (ui !== "zh" && ui !== "en") ui = /^zh/i.test(navigator.language || "") ? "zh" : "en";
  doc.documentElement.setAttribute("data-palette", p);
  doc.documentElement.setAttribute("data-ui", ui);
}

frame.addEventListener("load", () => {
  themeFrame();
  render();
});

// Keep the preview roughly where the writing is
body.addEventListener("scroll", () => {
  const doc = frameDoc();
  const el = doc && doc.scrollingElement;
  if (!el) return;
  const max = body.scrollHeight - body.clientHeight;
  const ratio = max > 0 ? body.scrollTop / max : 0;
  el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
});

// Status line: the reading time, or a message that stays for a few seconds
let holdUntil = 0;
function setStatus(text, bad = false, hold = false) {
  if (!hold && Date.now() < holdUntil) return;
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("bad", bad);
  if (hold) {
    holdUntil = Date.now() + 3000;
    setTimeout(render, 3100);
  }
}

// ---------------------------------------------------------------------------
// Draft, kept in this browser so a closed tab loses nothing
// ---------------------------------------------------------------------------
let draftTimer = 0;
function saveDraftSoon() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 400);
}
function saveDraft() {
  const draft = {
    mode: state.mode,
    slugTouched: state.slugTouched,
    opened: state.opened && { ...state.opened, date: state.opened.date ? state.opened.date.toISOString() : null },
    body: body.value,
    publishedBody,
    fields: Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value])),
  };
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch (_) {}
}
function loadDraft() {
  let d = null;
  try {
    d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  } catch (_) {}
  if (!d) return false;
  for (const [k, v] of Object.entries(d.fields || {})) if (fields[k]) fields[k].value = v;
  body.value = d.body || "";
  publishedBody = d.publishedBody || "";
  state.slugTouched = !!d.slugTouched;
  state.opened = d.opened ? { ...d.opened, date: d.opened.date ? new Date(d.opened.date) : null } : null;
  setMode(d.mode === "note" ? "note" : "post");
  return true;
}

function clearEditor(mode = state.mode) {
  for (const el of Object.values(fields)) el.value = "";
  fields.date.value = todayTaipei();
  body.value = "";
  state.opened = null;
  state.slugTouched = false;
  for (const img of state.images.values()) URL.revokeObjectURL(img.url);
  state.images.clear();
  setMode(mode);
  body.focus();
}

// ---------------------------------------------------------------------------
// Writing helpers
// ---------------------------------------------------------------------------
function insertText(text, selectFrom, selectTo) {
  body.focus();
  const start = body.selectionStart;
  // execCommand keeps the browser's undo history; setRangeText is the fallback
  if (!document.execCommand || !document.execCommand("insertText", false, text)) {
    body.setRangeText(text, body.selectionStart, body.selectionEnd, "end");
    body.dispatchEvent(new Event("input"));
  }
  if (selectFrom != null) body.setSelectionRange(start + selectFrom, start + (selectTo ?? selectFrom));
}

function wrap(marker) {
  const { selectionStart: a, selectionEnd: b, value } = body;
  const sel = value.slice(a, b);
  if (sel) insertText(`${marker}${sel}${marker}`, marker.length, marker.length + sel.length);
  else insertText(`${marker}${marker}`, marker.length);
}

function lineStart() {
  const a = body.selectionStart;
  return a === 0 || body.value[a - 1] === "\n";
}

function insertBlock(kind) {
  const nl = lineStart() ? "" : "\n\n";
  const sel = body.value.slice(body.selectionStart, body.selectionEnd);
  if (kind === "code") {
    const code = sel || "";
    insertText(`${nl}\`\`\`go\n${code}\n\`\`\`\n`, nl.length + 3, nl.length + 5);
  } else if (kind === "math") {
    const tex = sel || "";
    insertText(`${nl}$$\n${tex}\n$$\n`, nl.length + 3, nl.length + 3 + tex.length);
  } else if (kind === "note") {
    insertText(`${nl}> [!note]\n> ${sel}`, nl.length + 12 + sel.length);
  } else if (kind === "link") {
    const text = sel || "text";
    insertText(`[${text}](https://)`, text.length + 3, text.length + 11);
  } else if (kind === "image") {
    $("#image-file").click();
  }
}

function indent(out) {
  const { selectionStart: a, selectionEnd: b, value } = body;
  if (a === b && !out) return insertText("\t");
  const from = value.lastIndexOf("\n", a - 1) + 1;
  const block = value.slice(from, b);
  const changed = out ? block.replace(/^(\t| {1,4})/gm, "") : block.replace(/^/gm, "\t");
  body.setSelectionRange(from, b);
  insertText(changed, 0, changed.length);
}

// Pictures: kept in memory until published, then committed to posts/img/
function imageName(file) {
  const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg").replace(/[^a-z0-9]/g, "");
  const stem = (state.mode === "post" ? fields.slug.value.trim() : "note") || "img";
  return `${stem.replace(/[^A-Za-z0-9_-]/g, "-")}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${ext}`;
}

function addImages(files) {
  const added = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const name = imageName(file);
    state.images.set(name, { file, url: URL.createObjectURL(file), uploaded: false });
    added.push(`![${file.name && !/^image\.\w+$/.test(file.name) ? file.name.replace(/\.[^.]+$/, "") : ""}](img/${name})`);
    if (file.size > 2 * 1024 * 1024) setStatus(`${name} is ${(file.size / 1048576).toFixed(1)} MB; a smaller picture loads faster`, true, true);
  }
  if (added.length) insertText(`${lineStart() ? "" : "\n\n"}${added.join("\n\n")}\n`);
}

// ---------------------------------------------------------------------------
// Open a post or note from the repository
// ---------------------------------------------------------------------------
async function openDialog() {
  const dlg = $("#dlg-open");
  const list = $("#open-list");
  const err = $("#open-error");
  err.hidden = true;
  list.innerHTML = "<li class='muted'>Loading…</li>";
  $("#open-filter").value = "";
  dlg.showModal();
  try {
    const { map } = await github().files();
    const titles = new Map(site.posts.map((p) => [`posts/${p.category}/${p.slug}.md`, p.title]));
    const items = [...map.keys()]
      .filter((p) => /^posts\/(?!img\/)[^/]+\/[^/]+\.md$/.test(p) || /^notes\/(?!readme)[^/]+\.md$/i.test(p))
      .sort((a, b) => (a.startsWith("notes/") === b.startsWith("notes/") ? b.localeCompare(a) : a.startsWith("notes/") ? 1 : -1))
      .map((path) => ({ path, sha: map.get(path), label: titles.get(path) || path }));
    list.innerHTML = "";
    for (const it of items) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = `<span>${escapeHtml(it.label)}</span><small>${escapeHtml(it.path)}</small>`;
      btn.dataset.search = `${it.label} ${it.path}`.toLowerCase();
      btn.addEventListener("click", () => openFile(it.path).then(() => dlg.close(), (e) => showError(err, e)));
      li.append(btn);
      list.append(li);
    }
  } catch (e) {
    list.innerHTML = "";
    showError(err, e);
  }
}

$("#open-filter").addEventListener("input", (e) => {
  const q = e.target.value.toLowerCase();
  for (const b of $$("#open-list button")) b.parentElement.hidden = !b.dataset.search.includes(q);
});

async function openFile(path) {
  if (isDirty() && !confirm("Replace what is in the editor now? (It is not published.)")) return;
  const { text, sha } = await github().readText(path);
  const { attributes, body: md, frontmatter } = fm(text);
  const isNote = path.startsWith("notes/");
  const known = isNote ? NOTE_KEYS : POST_KEYS;
  const extra = Object.fromEntries(Object.entries(attributes).filter(([k]) => !known.includes(k)));
  const dateRaw = (String(frontmatter || "").match(/^date:\s*(.+?)\s*$/m) || [])[1] || "";
  clearEditor(isNote ? "note" : "post");
  if (isNote) {
    fields.post.value = attributes.post ? String(attributes.post) : "";
    const slug = path.slice(6, -3);
    const date = new Date(attributes.date || slug.replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2}).*/, "$1T$2:$3:00+08:00"));
    state.opened = { path, sha, extra, dateRaw: dateRaw.replace(/^["']|["']$/g, ""), date: Number.isNaN(date.getTime()) ? null : date };
  } else {
    const [, category, slug] = path.match(/^posts\/([^/]+)\/(.+)\.md$/);
    fields.title.value = attributes.title ? String(attributes.title) : "";
    fields.category.value = category;
    fields.slug.value = slug;
    fields.date.value = ymd(attributes.date);
    fields.lang.value = /^zh/i.test(attributes.lang || "") ? "zh" : /^en/i.test(attributes.lang || "") ? "en" : "";
    fields.description.value = attributes.description ? String(attributes.description) : "";
    state.opened = { path, sha, extra, date: null };
    state.slugTouched = true;
  }
  body.value = md.replace(/^\n+/, "");
  publishedBody = body.value;
  setMode(isNote ? "note" : "post");
  saveDraft();
  setStatus(`Opened ${path}`, false, true);
}

function isDirty() {
  return body.value.trim() !== "" && body.value !== publishedBody;
}

function showError(el, e) {
  el.textContent = e instanceof Error ? e.message : String(e);
  el.hidden = false;
}

// ---------------------------------------------------------------------------
// Publish: one commit to main with the file (and any new pictures)
// ---------------------------------------------------------------------------
function fileText() {
  const extra = state.opened ? Object.entries(state.opened.extra || {}) : [];
  const text = `${body.value.replace(/\s+$/, "")}\n`;
  if (state.mode === "post") {
    return (
      frontMatter([
        ["title", fields.title.value.trim()],
        ["date", fields.date.value],
        ["category", fields.category.value.trim()],
        ["lang", fields.lang.value],
        ["description", fields.description.value.trim()],
        ...extra,
      ]) + text
    );
  }
  return frontMatter([["date", state.notedDateRaw], ["post", fields.post.value.trim()], ...extra]) + text;
}

let plan = null;

async function preparePublish() {
  const dlg = $("#dlg-publish");
  const err = $("#publish-error");
  const warn = $("#publish-warn");
  err.hidden = true;
  warn.hidden = true;
  $("#publish-go").disabled = true;
  $("#publish-files").innerHTML = "<li class='muted'>Checking the repository…</li>";

  if (!getToken()) return openTokenDialog();
  $("#publish-title").textContent = state.mode === "post" ? `Publish “${fields.title.value.trim() || "Untitled"}”?` : "Publish this note?";
  dlg.showModal();

  try {
    if (state.mode === "post") {
      if (!fields.title.value.trim()) throw new Error("The post needs a title.");
      if (!postPath()) throw new Error("Pick a category and a file name (letters, numbers, - and _).");
      if (!fields.date.value) throw new Error("The post needs a date.");
    }
    if (!body.value.trim()) throw new Error("There is nothing to publish yet.");

    const gh = github();
    const { map } = await gh.files();
    const warnings = [];
    const deletes = [];
    let path;
    let pageUrl;
    if (state.mode === "post") {
      path = postPath();
      if (map.has(path) && (!state.opened || state.opened.path !== path)) {
        throw new Error(`${path} already exists. Open it to edit it, or pick another file name.`);
      }
      if (state.opened && state.opened.path !== path && map.has(state.opened.path)) deletes.push(state.opened.path);
      pageUrl = `${site.siteUrl}/posts/${fields.category.value.trim()}/${fields.slug.value.trim()}.html`;
    } else if (state.opened) {
      path = state.opened.path;
      state.notedDateRaw = state.opened.dateRaw || (state.opened.date ? state.opened.date.toISOString() : "");
    } else {
      // notes/YYYY-MM-DD-HHMM.md in Taipei time; -2, -3... if taken (like `pnpm note`)
      const { day, time } = taipeiNow();
      let slug = `${day}-${time.replace(":", "")}`;
      for (let n = 2; map.has(`notes/${slug}.md`); n++) slug = `${day}-${time.replace(":", "")}-${n}`;
      path = `notes/${slug}.md`;
      state.notedDateRaw = `${day}T${time}:00+08:00`;
    }
    if (state.mode === "note") pageUrl = `${site.siteUrl}/${path.replace(/\.md$/, ".html")}`;

    if (state.opened && map.has(state.opened.path) && map.get(state.opened.path) !== state.opened.sha) {
      warnings.push(`${state.opened.path} changed on GitHub after you opened it. Publishing replaces those changes with what is here.`);
    }
    if (state.opened && !map.has(state.opened.path)) warnings.push(`${state.opened.path} is no longer on GitHub. Publishing adds it again.`);

    // pictures this text uses that are not in the repository yet
    const used = new Set([...body.value.matchAll(/\(img\/([^)\s"]+)/g)].map((m) => decodeURIComponent(m[1])));
    const images = [...state.images.entries()].filter(([name, img]) => used.has(name) && !img.uploaded);
    for (const [name] of images) if (map.has(`posts/img/${name}`)) throw new Error(`posts/img/${name} already exists.`);
    const missing = [...used].filter((name) => !state.images.has(name) && !map.has(`posts/img/${name}`));
    if (missing.length) warnings.push(`Not found in posts/img: ${missing.join(", ")}`);

    const text = fileText();
    plan = { path, text, deletes, images, pageUrl };
    const li = (s) => `<li><code>${escapeHtml(s)}</code></li>`;
    $("#publish-files").innerHTML =
      li(`${state.opened && state.opened.path === path ? "update" : "add"} ${path}`) +
      images.map(([name]) => li(`add posts/img/${name}`)).join("") +
      deletes.map((d) => li(`delete ${d}`)).join("");
    if (warnings.length) {
      warn.innerHTML = warnings.map(escapeHtml).join("<br />");
      warn.hidden = false;
    }
    $("#publish-go").disabled = false;
    $("#publish-go").focus();
  } catch (e) {
    $("#publish-files").innerHTML = "";
    showError(err, e);
  }
}

async function publish() {
  if (!plan) return;
  const go = $("#publish-go");
  const err = $("#publish-error");
  go.disabled = true;
  go.textContent = "Publishing…";
  err.hidden = true;
  try {
    const files = [{ path: plan.path, text: plan.text }];
    for (const [name, img] of plan.images) files.push({ path: `posts/img/${name}`, base64: await fileToBase64(img.file) });
    const title = state.mode === "post" ? fields.title.value.trim() : plan.path.slice(6, -3);
    const verb = state.opened && state.opened.path === plan.path ? "Update" : state.opened ? "Move" : state.mode === "post" ? "Publish" : "Add";
    const message = `${verb} ${state.mode} ${title}\n\nPublished from the editor (/editor/).`;
    const commit = await github().commit({ message, files, deletes: plan.deletes });

    for (const [, img] of plan.images) img.uploaded = true;
    const { map } = await github().files().catch(() => ({ map: new Map() }));
    const date = state.mode === "note" ? new Date(state.notedDateRaw) : null;
    state.opened = {
      path: plan.path,
      sha: map.get(plan.path) || null,
      extra: state.opened ? state.opened.extra : {},
      dateRaw: state.mode === "note" ? state.notedDateRaw : undefined,
      date: date && !Number.isNaN(date.getTime()) ? date : null,
    };
    state.slugTouched = true;
    publishedBody = body.value;
    setMode(state.mode);
    saveDraft();
    $("#dlg-publish").close();

    const a = (href, text) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a></li>`;
    $("#done-links").innerHTML =
      a(plan.pageUrl, `${plan.pageUrl.replace(/^https?:\/\//, "")} (live after the rebuild)`) +
      a(commit.html_url, "The commit") +
      a(`https://github.com/${site.repo}/actions`, "The deploy on GitHub Actions");
    $("#dlg-done").showModal();
    setStatus("Published", false, true);
  } catch (e) {
    showError(err, e);
  } finally {
    go.disabled = false;
    go.textContent = "Publish";
  }
}

// ---------------------------------------------------------------------------
// Token dialog
// ---------------------------------------------------------------------------
function openTokenDialog() {
  const dlg = $("#dlg-token");
  $("#repo-name").textContent = site.repo;
  const [owner] = site.repo.split("/");
  const params = new URLSearchParams({
    name: "foodchain.dev editor",
    description: "Publish posts and notes from foodchain.dev/editor",
    target_name: owner,
    expires_in: "90",
    contents: "write",
  });
  $("#token-link").href = `https://github.com/settings/personal-access-tokens/new?${params}`;
  $("#token-input").value = "";
  $("#token-remember").checked = !!localStorage.getItem(TOKEN_KEY);
  $("#token-error").hidden = true;
  $("#token-forget").hidden = !getToken();
  dlg.showModal();
}

$("#token-save").addEventListener("click", async () => {
  const token = $("#token-input").value.trim();
  const err = $("#token-error");
  err.hidden = true;
  if (!token) return showError(err, "Paste a token first.");
  try {
    const gh = new GitHub({ token, repo: site.repo, branch: site.branch });
    const me = await gh.user();
    const repo = await gh.req("GET", `/repos/${site.repo}`);
    if (repo.permissions && repo.permissions.push === false) throw new Error(`@${me.login} cannot push to ${site.repo}.`);
    setToken(token, $("#token-remember").checked);
    $("#dlg-token").close();
    setStatus(`Connected as @${me.login}`, false, true);
  } catch (e) {
    showError(err, e.status === 401 ? "GitHub did not accept this token." : e);
  }
});
$("#token-forget").addEventListener("click", () => {
  setToken("", false);
  $("#dlg-token").close();
  setStatus("Token forgotten", false, true);
});

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
for (const b of $$("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
for (const b of $$("[data-pane]"))
  b.addEventListener("click", () => {
    $(".ed-panes").dataset.pane = b.dataset.pane;
    for (const x of $$("[data-pane]")) if (x.tagName === "BUTTON") x.setAttribute("aria-pressed", String(x === b));
  });
for (const b of $$("[data-wrap]")) b.addEventListener("click", () => wrap(b.dataset.wrap));
for (const b of $$("[data-insert]")) b.addEventListener("click", () => insertBlock(b.dataset.insert));

$("#btn-new").addEventListener("click", () => {
  if (isDirty() && !confirm("Start over? What is in the editor now is not published.")) return;
  clearEditor();
  publishedBody = "";
  saveDraft();
});
$("#btn-open").addEventListener("click", openDialog);
$("#btn-account").addEventListener("click", openTokenDialog);
$("#btn-publish").addEventListener("click", preparePublish);
$("#publish-go").addEventListener("click", publish);

fields.title.addEventListener("input", () => {
  if (!state.slugTouched && !state.opened) fields.slug.value = slugFromTitle(fields.title.value);
  showPaths();
  schedule();
});
fields.slug.addEventListener("input", () => {
  state.slugTouched = fields.slug.value.trim() !== "";
  showPaths();
  schedule();
});
for (const k of ["category", "date", "lang", "description", "post"]) {
  fields[k].addEventListener("input", () => {
    showPaths();
    schedule();
  });
}
body.addEventListener("input", schedule);

body.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === "Tab" && !mod && !e.altKey) {
    e.preventDefault();
    indent(e.shiftKey);
  } else if (mod && e.key.toLowerCase() === "b") {
    e.preventDefault();
    wrap("**");
  } else if (mod && e.key.toLowerCase() === "i") {
    e.preventDefault();
    wrap("*");
  } else if (mod && e.key.toLowerCase() === "k") {
    e.preventDefault();
    insertBlock("link");
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveDraft();
    setStatus("Draft saved in this browser", false, true);
  }
});

body.addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (files.length) {
    e.preventDefault();
    addImages(files);
  }
});
body.addEventListener("dragover", (e) => {
  if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) e.preventDefault();
});
body.addEventListener("drop", (e) => {
  const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (files.length) {
    e.preventDefault();
    addImages(files);
  }
});
$("#image-file").addEventListener("change", (e) => {
  addImages([...e.target.files]);
  e.target.value = "";
});

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeFrame);
setInterval(showPaths, 30 * 1000); // the new note's file name follows the clock

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
(async () => {
  try {
    const res = await fetch(`site-data.json?v=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      site = { ...site, ...data, posts: (data.posts || []).map((p) => ({ ...p, date: new Date(p.date) })) };
    }
  } catch (_) {}
  $("#categories").innerHTML = [...new Set(site.posts.map((p) => p.category))].map((c) => `<option value="${escapeHtml(c)}"></option>`).join("");
  $("#post-keys").innerHTML = site.posts
    .map((p) => `<option value="${escapeHtml(`${p.category}/${p.slug}`)}">${escapeHtml(p.title)}</option>`)
    .join("");

  if (!loadDraft()) clearEditor("post");
  if (!fields.date.value) fields.date.value = todayTaipei();
  showPaths();
  themeFrame();
  render();
  refreshAccount();
})();
