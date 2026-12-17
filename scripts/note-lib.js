// Shared by `pnpm note` and the issue-to-note workflow: write one note file.
import fs from "fs";
import path from "path";

const p = (n) => String(n).padStart(2, "0");

// Note types: the key goes in the frontmatter (`type: idea`), the labels are
// what the site shows. 想法 / Idea etc. are accepted as input too.
export const NOTE_TYPES = {
  idea: { en: "Idea", zh: "想法" },
  question: { en: "Question", zh: "問題" },
  observation: { en: "Observation", zh: "觀察" },
};

// "idea", "Idea", "想法" or "想法 (idea)" -> "idea"; null when none matches
export function noteType(value) {
  if (!value) return null;
  const v = String(value).trim().toLowerCase();
  if (NOTE_TYPES[v]) return v;
  for (const [key, l] of Object.entries(NOTE_TYPES)) {
    if (v === l.zh || v === l.en.toLowerCase() || v.includes(`(${key})`) || v.startsWith(l.zh)) return key;
  }
  return null;
}

// ["Career", "#p2p"], "career, p2p" or "#career #p2p" -> ["career", "p2p"]
// (spaces and commas separate tags: write a two-word tag as "system-design")
// (lowercase, no "#", other characters than letters, digits, _ and - become "-", no duplicates)
export function noteTags(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(/[\s,，、]+/);
  const tags = list
    .map((t) => String(t).trim().replace(/^#+/, "").trim().toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean);
  return [...new Set(tags)];
}

// notes/YYYY-MM-DD-HHMM.md in Taipei time (UTC+8 all year); -2, -3... if taken
export function writeNote({ text, post = null, type = null, tags = [], when = new Date(), dir = "notes" }) {
  const t = new Date(when.getTime() + 8 * 3600 * 1000);
  const day = `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
  const time = `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
  let slug = `${day}-${time.replace(":", "")}`;
  for (let n = 2; fs.existsSync(path.join(dir, `${slug}.md`)); n++) slug = `${day}-${time.replace(":", "")}-${n}`;

  const front = [`date: ${day}T${time}:00+08:00`];
  if (type) front.push(`type: ${type}`);
  if (tags.length) front.push(`tags: [${tags.join(", ")}]`);
  if (post) front.push(`post: ${post}`);
  const file = path.join(dir, `${slug}.md`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `---\n${front.join("\n")}\n---\n\n${text.trim()}\n`);
  return { file, slug };
}

// "life/iteration", "posts/life/iteration.md" or a full post URL -> "life/iteration"
// (null when it does not name a post in posts/)
export function postKey(value, postsDir = "posts") {
  if (!value) return null;
  const m = String(value).trim().match(/(?:^|\/)(?:posts\/)?([\w-]+)\/([\w.-]+?)(?:\.(?:html|md))?\/?(?:[?#].*)?$/);
  if (!m) return null;
  const key = `${m[1]}/${m[2]}`;
  return fs.existsSync(path.join(postsDir, `${key}.md`)) ? key : null;
}
