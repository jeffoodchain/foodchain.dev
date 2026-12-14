// The editor at http://localhost:3000/editor/ (`pnpm dev` only): write a post
// or a note, see it exactly as the site will show it, keep drafts, and publish.
//
// The preview runs lib/render.js, the same code build.js uses, with the same
// markdown-it, highlight.js and KaTeX (esbuild bundles them from node_modules).
// Files are read and written by the dev server (scripts/editor-api.js):
//   drafts/   your drafts and pasted pictures; gitignored, never public
//   posts/, notes/   where Publish writes; then it can commit and push
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import katex from "@traptitech/markdown-it-katex";
import mark from "markdown-it-mark";
import fm from "front-matter";
import {
  createRenderer, enrich, atBase, sheet, tocBlock, catLabel, postByline, readingMinutes, detectLang, htmlLang,
  t, tpeParts, tpeZh, linkedPost, escapeHtml,
} from "../lib/render.js";
import { frontMatter, ymd, taipeiNow, slugFromTitle } from "./frontmatter.js";

const { renderMarkdown } = createRenderer({ MarkdownIt, hljs, katex, mark });

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const CURRENT_KEY = "editor:current-draft"; // which draft this browser was on
const POST_KEYS = ["title", "date", "category", "lang", "description"];
const NOTE_KEYS = ["date", "post"];

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let site = { siteUrl: "https://foodchain.dev", siteName: "Fu-Chuan Chung", posts: [], previews: {} };
const state = {
  mode: "post",
  draftId: "",
  // the published file this draft edits: { path, extra: {key: value}, dateRaw, date }
  opened: null,
  slugTouched: false,
  savedText: "", // what is on disk in drafts/, to know when to save
  publishedText: "", // the text as last opened or published
};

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
// The dev server
// ---------------------------------------------------------------------------
async function api(method, route, data) {
  const res = await fetch(`/__editor/${route}`, {
    method,
    headers: { "X-Editor": "1", ...(data ? { "Content-Type": "application/json" } : {}) },
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });
  let json = {};
  try {
    json = await res.json();
  } catch (_) {}
  if (!res.ok) {
    if (res.status === 404 && !json.error) throw new Error("The editor needs `pnpm dev` running (it is not on the public site).");
    throw Object.assign(new Error(json.error || `${res.status} ${res.statusText}`), { partial: json.partial });
  }
  return json;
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

function draftLabel() {
  if (state.mode === "post") return fields.title.value.trim() || "Untitled post";
  const first = body.value.trim().split("\n")[0] || "";
  return `Note: ${first.slice(0, 40) || "empty"}`;
}

function showPaths() {
  const pp = postPath();
  $("#post-path").textContent = pp
    ? `Publishes to ${pp}${state.opened && state.opened.path !== pp ? `  (moved from ${state.opened.path})` : ""}`
    : "Pick a category and a file name (letters, numbers, - and _).";
  $("#note-path").textContent = state.opened
    ? `Publishes to ${state.opened.path}`
    : `Publishes to notes/${noteSlugNow()}.md (the time you publish, Taipei)`;
  $("#file-label").textContent = state.opened ? `Editing ${state.opened.path}` : state.mode === "post" ? "New post" : "New note";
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

// Pictures: `img/x.png` is posts/img/x.png once published; pictures pasted
// into a draft are still in drafts/img/.
const draftImages = new Set();
function fixImages(html) {
  return html.replace(/src="\.\.\/img\/([^"]+)"/g, (whole, name) =>
    draftImages.has(decodeURIComponent(name.replace(/&amp;/g, "&"))) ? `src="/__editor/img/${name}"` : `src="../posts/img/${name}"`
  );
}

function renderPost(text) {
  const raw = renderMarkdown(text);
  const lang = detectLang(fields.lang.value, raw);
  const minutes = readingMinutes(raw);
  const html = enrich(raw, { posts: site.posts, previews: site.previews, siteName: site.siteName }).html;
  const base = "..";
  const category = fields.category.value.trim() || "tech";
  const date = new Date(fields.date.value || todayTaipei());
  const summary = fields.description.value.trim();
  const content = sheet({
    kicker: `<a href="${base}/categories/${escapeHtml(category)}.html">${catLabel(category)}</a>`,
    title: escapeHtml(fields.title.value.trim() || "Untitled"),
    dek: summary ? escapeHtml(summary) : "",
    byline: postByline({ date, minutes, lang }, site.siteName),
    toc: tocBlock(html),
    body: fixImages(atBase(html, base)),
    lang,
    cls: "post",
  });
  return { content, lang, layout: "read", minutes };
}

function renderNote(text) {
  const raw = renderMarkdown(text);
  const lang = detectLang("", raw);
  const html = enrich(raw, { posts: site.posts, previews: site.previews, siteName: site.siteName }).html;
  const base = "..";
  const date = (state.opened && state.opened.date) || new Date();
  const p = tpeParts(date);
  const z = tpeZh(date);
  const key = fields.post.value.trim().replace(/^posts\//, "").replace(/\.(md|html)$/, "");
  const quote = key ? site.posts.find((x) => `${x.category}/${x.slug}` === key) : null;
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
  return { content, lang, layout: "single", minutes: readingMinutes(raw), unknownPost: key && !quote ? key : "" };
}

let timer = 0;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(render, 120);
  saveSoon();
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
    setStatus(out.unknownPost ? `No post called ${out.unknownPost}` : `${out.minutes} min read${saveNote()}`, !!out.unknownPost);
  } catch (err) {
    setStatus(`Preview error: ${err.message}`, true);
  }
}

// The site's colours and interface language, as the site itself picks them
// (the preview frame runs no scripts of its own)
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
  el.scrollTop = (max > 0 ? body.scrollTop / max : 0) * (el.scrollHeight - el.clientHeight);
});

// Status line: reading time and draft state, or a message for a few seconds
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
// Drafts: drafts/<id>.json on this computer, saved as you type
// ---------------------------------------------------------------------------
function draftData() {
  return {
    label: draftLabel(),
    mode: state.mode,
    slugTouched: state.slugTouched,
    opened: state.opened && { ...state.opened, date: state.opened.date ? state.opened.date.toISOString() : null },
    publishedText: state.publishedText,
    body: body.value,
    fields: Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value])),
  };
}

const snapshot = () => JSON.stringify({ ...draftData(), label: "" });
let saveTimer = 0;
let saving = null;
let saveError = "";

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 800);
}

function newDraftId() {
  const { day, time } = taipeiNow();
  return `${day}-${time.replace(":", "")}-${Math.random().toString(36).slice(2, 6)}`;
}

async function saveDraft({ force = false } = {}) {
  clearTimeout(saveTimer);
  const empty = !body.value.trim() && !fields.title.value.trim();
  if (!force && (snapshot() === state.savedText || (empty && !state.draftId))) return;
  if (!state.draftId) state.draftId = newDraftId();
  const snap = snapshot();
  const id = state.draftId;
  saving = api("PUT", `draft?id=${encodeURIComponent(id)}`, draftData())
    .then(() => {
      state.savedText = snap;
      saveError = "";
      localStorage.setItem(CURRENT_KEY, id);
    })
    .catch((err) => {
      saveError = err.message;
    })
    .finally(() => {
      saving = null;
      render();
    });
  return saving;
}

function saveNote() {
  if (saveError) return ` · Not saved: ${saveError}`;
  if (!state.draftId) return "";
  return snapshot() === state.savedText ? " · Draft saved" : " · Saving…";
}

function applyDraft(d, id) {
  for (const el of Object.values(fields)) el.value = "";
  for (const [k, v] of Object.entries(d.fields || {})) if (fields[k]) fields[k].value = v;
  body.value = d.body || "";
  state.draftId = id;
  state.slugTouched = !!d.slugTouched;
  state.publishedText = d.publishedText || "";
  state.opened = d.opened ? { ...d.opened, date: d.opened.date ? new Date(d.opened.date) : null } : null;
  setMode(d.mode === "note" ? "note" : "post");
  state.savedText = snapshot();
  findDraftImages();
}

async function openDraft(id) {
  const d = await api("GET", `draft?id=${encodeURIComponent(id)}`);
  await leaveCurrent();
  applyDraft(d, id);
  localStorage.setItem(CURRENT_KEY, id);
  setStatus("Draft opened", false, true);
}

// Before switching to something else: save what is here
async function leaveCurrent() {
  await saveDraft();
  if (saving) await saving;
}

function clearEditor(mode = state.mode) {
  for (const el of Object.values(fields)) el.value = "";
  fields.date.value = todayTaipei();
  body.value = "";
  state.draftId = "";
  state.opened = null;
  state.slugTouched = false;
  state.publishedText = "";
  state.savedText = "";
  localStorage.removeItem(CURRENT_KEY);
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
    insertText(`${nl}\`\`\`go\n${sel}\n\`\`\`\n`, nl.length + 3, nl.length + 5);
  } else if (kind === "math") {
    insertText(`${nl}$$\n${sel}\n$$\n`, nl.length + 3, nl.length + 3 + sel.length);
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

// Pictures: saved to drafts/img/ right away, moved to posts/img/ on Publish
function imageName(file) {
  const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg").replace(/[^a-z0-9]/g, "");
  const stem = (state.mode === "post" ? fields.slug.value.trim() : "note") || "img";
  return `${stem.replace(/[^A-Za-z0-9_-]/g, "-")}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${ext}`;
}

async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function addImages(files) {
  const added = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const name = imageName(file);
    try {
      await api("POST", "image", { name, base64: await fileToBase64(file) });
    } catch (err) {
      setStatus(`Could not save the picture: ${err.message}`, true, true);
      continue;
    }
    draftImages.add(name);
    const alt = file.name && !/^image\.\w+$/.test(file.name) ? file.name.replace(/\.[^.]+$/, "") : "";
    added.push(`![${alt}](img/${name})`);
    if (file.size > 2 * 1024 * 1024) setStatus(`${name} is ${(file.size / 1048576).toFixed(1)} MB; a smaller picture loads faster`, true, true);
  }
  if (added.length) insertText(`${lineStart() ? "" : "\n\n"}${added.join("\n\n")}\n`);
}

// Pictures the text uses, by name
const usedImages = () => [...new Set([...body.value.matchAll(/\(img\/([^)\s"]+)/g)].map((m) => decodeURIComponent(m[1])))];

// After opening a draft: which of its pictures are still in drafts/img/
async function findDraftImages() {
  for (const name of usedImages()) {
    try {
      const res = await fetch(`/__editor/img/${encodeURIComponent(name)}`, { method: "HEAD", headers: { "X-Editor": "1" }, cache: "no-store" });
      if (res.ok) draftImages.add(name);
    } catch (_) {}
  }
  render();
}

// ---------------------------------------------------------------------------
// Open: drafts, posts and notes in this folder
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
    const { posts, notes, drafts } = await api("GET", "files");
    list.innerHTML = "";
    const section = (title) => {
      const li = document.createElement("li");
      li.className = "ed-list-head";
      li.textContent = title;
      list.append(li);
    };
    const item = (label, sub, onClick) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = `<span>${escapeHtml(label)}</span><small>${escapeHtml(sub)}</small>`;
      btn.dataset.search = `${label} ${sub}`.toLowerCase();
      btn.addEventListener("click", () => onClick().then(() => dlg.close(), (e) => showError(err, e)));
      li.append(btn);
      list.append(li);
    };
    if (drafts.length) {
      section("Drafts (only on this computer)");
      for (const d of drafts) item(d.title, `drafts/${d.id}.json${d.savedAt ? ` · ${new Date(d.savedAt).toLocaleString()}` : ""}`, () => openDraft(d.id));
    }
    section("Posts");
    posts.sort((a, b) => a.path.localeCompare(b.path));
    for (const p of posts) item(p.title || p.path, p.path, () => openFile(p.path));
    section("Notes");
    notes.sort((a, b) => b.path.localeCompare(a.path));
    for (const n of notes) item(n.path.slice(6, -3), n.path, () => openFile(n.path));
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
  const { text } = await api("GET", `file?path=${encodeURIComponent(path)}`);
  await leaveCurrent();
  const { attributes, body: md, frontmatter } = fm(text);
  const isNote = path.startsWith("notes/");
  const known = isNote ? NOTE_KEYS : POST_KEYS;
  // front matter the editor has no field for (e.g. a note's type and tags) is kept as is
  const extra = Object.fromEntries(Object.entries(attributes).filter(([k]) => !known.includes(k)));
  clearEditor(isNote ? "note" : "post");
  if (isNote) {
    const dateRaw = ((String(frontmatter || "").match(/^date:\s*(.+?)\s*$/m) || [])[1] || "").replace(/^["']|["']$/g, "");
    const slug = path.slice(6, -3);
    const date = new Date(dateRaw || slug.replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2}).*/, "$1T$2:$3:00+08:00"));
    fields.post.value = attributes.post ? String(attributes.post) : "";
    state.opened = { path, extra, dateRaw, date: Number.isNaN(date.getTime()) ? null : date };
  } else {
    const [, category, slug] = path.match(/^posts\/([^/]+)\/(.+)\.md$/);
    fields.title.value = attributes.title ? String(attributes.title) : "";
    fields.category.value = category;
    fields.slug.value = slug;
    fields.date.value = ymd(attributes.date);
    fields.lang.value = /^zh/i.test(attributes.lang || "") ? "zh" : /^en/i.test(attributes.lang || "") ? "en" : "";
    fields.description.value = attributes.description ? String(attributes.description) : "";
    state.opened = { path, extra, date: null };
    state.slugTouched = true;
  }
  body.value = md.replace(/^\n+/, "");
  state.publishedText = body.value;
  // editing a published file starts a draft for it when you change something
  state.draftId = "";
  state.savedText = snapshot();
  setMode(isNote ? "note" : "post");
  setStatus(`Opened ${path}`, false, true);
}

function showError(el, e) {
  el.textContent = e instanceof Error ? e.message : String(e);
  el.hidden = false;
}

// ---------------------------------------------------------------------------
// Publish: write the file into posts/ or notes/, then (by default) commit
// just that file and push main. GitHub Pages rebuilds the site from the push.
// ---------------------------------------------------------------------------
function fileText(noteDateRaw) {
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
  return frontMatter([["date", noteDateRaw], ["post", fields.post.value.trim()], ...extra]) + text;
}

let plan = null;

async function preparePublish() {
  const dlg = $("#dlg-publish");
  const err = $("#publish-error");
  const warn = $("#publish-warn");
  err.hidden = true;
  warn.hidden = true;
  plan = null;
  $("#publish-go").disabled = true;
  $("#publish-files").innerHTML = "<li class='muted'>Checking…</li>";
  $("#publish-title").textContent = state.mode === "post" ? `Publish “${fields.title.value.trim() || "Untitled"}”?` : "Publish this note?";
  dlg.showModal();

  try {
    if (state.mode === "post") {
      if (!fields.title.value.trim()) throw new Error("The post needs a title.");
      if (!postPath()) throw new Error("Pick a category and a file name (letters, numbers, - and _).");
      if (!fields.date.value) throw new Error("The post needs a date.");
    }
    if (!body.value.trim()) throw new Error("There is nothing to publish yet.");

    const [{ posts, notes }, gitInfo] = await Promise.all([api("GET", "files"), api("GET", "git")]);
    const exists = new Set([...posts, ...notes].map((f) => f.path));
    const warnings = [];
    const deletes = [];
    let path;
    let noteDateRaw = "";
    if (state.mode === "post") {
      path = postPath();
      if (exists.has(path) && (!state.opened || state.opened.path !== path)) {
        throw new Error(`${path} already exists. Open it to edit it, or pick another file name.`);
      }
      if (state.opened && state.opened.path !== path && exists.has(state.opened.path)) deletes.push(state.opened.path);
    } else if (state.opened) {
      path = state.opened.path;
      noteDateRaw = state.opened.dateRaw || (state.opened.date ? state.opened.date.toISOString() : "");
    } else {
      // notes/YYYY-MM-DD-HHMM.md in Taipei time; -2, -3... if taken (like `pnpm note`)
      const { day, time } = taipeiNow();
      let slug = `${day}-${time.replace(":", "")}`;
      for (let n = 2; exists.has(`notes/${slug}.md`); n++) slug = `${day}-${time.replace(":", "")}-${n}`;
      path = `notes/${slug}.md`;
      noteDateRaw = `${day}T${time}:00+08:00`;
    }
    const pageUrl =
      state.mode === "post"
        ? `${site.siteUrl}/posts/${fields.category.value.trim()}/${fields.slug.value.trim()}.html`
        : `${site.siteUrl}/${path.replace(/\.md$/, ".html")}`;

    const images = usedImages().filter((n) => draftImages.has(n));

    // the commit and push need git on main
    const commitBox = $("#publish-commit");
    if (gitInfo.branch && gitInfo.branch !== "main") {
      commitBox.checked = false;
      commitBox.disabled = true;
      warnings.push(`Git is on "${gitInfo.branch}", so the file is only saved. Commit it on main to publish.`);
    } else {
      commitBox.disabled = !gitInfo.branch;
      if (!gitInfo.branch) commitBox.checked = false;
    }

    plan = { path, text: fileText(noteDateRaw), deletes, images, pageUrl, noteDateRaw };
    const li = (s) => `<li><code>${escapeHtml(s)}</code></li>`;
    $("#publish-files").innerHTML =
      li(`${exists.has(path) ? "update" : "add"} ${path}`) +
      images.map((name) => li(`add posts/img/${name}`)).join("") +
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
  const commit = $("#publish-commit").checked;
  try {
    const title = state.mode === "post" ? fields.title.value.trim() : plan.path.slice(6, -3);
    const verb = state.opened && state.opened.path === plan.path ? "Update" : state.opened ? "Move" : state.mode === "post" ? "Add post:" : "Add note";
    const result = await api("POST", "publish", {
      path: plan.path,
      text: plan.text,
      deletes: plan.deletes,
      images: plan.images,
      commit,
      message: `${verb} ${title}`,
    });
    afterPublish();
    $("#dlg-publish").close();
    const a = (href, text) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a></li>`;
    $("#done-title").textContent = result.pushed ? "Published" : "Saved";
    $("#done-text").textContent = result.pushed
      ? "Committed and pushed to main. GitHub Pages rebuilds the site now, which usually takes a minute or two."
      : `${plan.path} is saved in this folder but not committed. It goes public when you commit and push it to main.`;
    $("#done-links").innerHTML =
      a(`../${plan.path.replace(/\.md$/, ".html")}`, "See it on this computer") +
      (result.pushed ? a(plan.pageUrl, `${plan.pageUrl.replace(/^https?:\/\//, "")} (after the rebuild)`) : "");
    $("#done-log").textContent = result.log || "";
    $("#dlg-done").showModal();
  } catch (e) {
    // a failed push still wrote and committed the file
    if (e.partial) afterPublish();
    showError(err, e);
  } finally {
    go.disabled = false;
    go.textContent = "Publish";
  }
}

// The draft has done its job: it is now the published file
function afterPublish() {
  const oldDraft = state.draftId;
  const date = state.mode === "note" ? new Date(plan.noteDateRaw) : null;
  state.opened = {
    path: plan.path,
    extra: state.opened ? state.opened.extra : {},
    dateRaw: state.mode === "note" ? plan.noteDateRaw : undefined,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
  };
  for (const name of plan.images) draftImages.delete(name);
  state.slugTouched = true;
  state.publishedText = body.value;
  state.draftId = "";
  state.savedText = snapshot();
  localStorage.removeItem(CURRENT_KEY);
  if (oldDraft) api("DELETE", `draft?id=${encodeURIComponent(oldDraft)}`).catch(() => {});
  setMode(state.mode);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
for (const b of $$("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
for (const b of $$("[data-pane]"))
  b.addEventListener("click", () => {
    $(".ed-panes").dataset.pane = b.dataset.pane;
    for (const x of $$("button[data-pane]")) x.setAttribute("aria-pressed", String(x === b));
  });
for (const b of $$("[data-wrap]")) b.addEventListener("click", () => wrap(b.dataset.wrap));
for (const b of $$("[data-insert]")) b.addEventListener("click", () => insertBlock(b.dataset.insert));

$("#btn-new").addEventListener("click", async () => {
  await leaveCurrent(); // the current text stays in Drafts
  clearEditor();
});
$("#btn-open").addEventListener("click", openDialog);
$("#btn-save").addEventListener("click", async () => {
  await saveDraft({ force: true });
  setStatus(saveError ? `Not saved: ${saveError}` : "Draft saved in drafts/", !!saveError, true);
});
$("#btn-publish").addEventListener("click", preparePublish);
$("#publish-go").addEventListener("click", publish);
$("#btn-discard").addEventListener("click", async () => {
  if (!state.draftId) return clearEditor();
  if (!confirm("Delete this draft? This cannot be undone.")) return;
  await api("DELETE", `draft?id=${encodeURIComponent(state.draftId)}`).catch(() => {});
  clearEditor();
  setStatus("Draft deleted", false, true);
});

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
  const key = e.key.toLowerCase();
  if (e.key === "Tab" && !mod && !e.altKey) {
    e.preventDefault();
    indent(e.shiftKey);
  } else if (mod && key === "b") {
    e.preventDefault();
    wrap("**");
  } else if (mod && key === "i") {
    e.preventDefault();
    wrap("*");
  } else if (mod && key === "k") {
    e.preventDefault();
    insertBlock("link");
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    $("#btn-save").click();
  }
});
window.addEventListener("beforeunload", (e) => {
  if (snapshot() !== state.savedText && (body.value.trim() || state.draftId)) {
    saveDraft();
    e.preventDefault();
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
setInterval(showPaths, 30 * 1000); // a new note's file name follows the clock

// ---------------------------------------------------------------------------
// Start: the draft this browser was on, or a blank post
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

  clearEditor("post");
  const last = localStorage.getItem(CURRENT_KEY);
  if (last) {
    try {
      applyDraft(await api("GET", `draft?id=${encodeURIComponent(last)}`), last);
    } catch (err) {
      localStorage.removeItem(CURRENT_KEY);
      if (!/No such draft/.test(err.message)) setStatus(err.message, true, true);
    }
  }
  showPaths();
  themeFrame();
  render();
})();
