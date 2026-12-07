// Shared by `pnpm note` and the issue-to-note workflow: write one note file.
import fs from "fs";
import path from "path";

const p = (n) => String(n).padStart(2, "0");

// notes/YYYY-MM-DD-HHMM.md in Taipei time (UTC+8 all year); -2, -3... if taken
export function writeNote({ text, post = null, when = new Date(), dir = "notes" }) {
  const t = new Date(when.getTime() + 8 * 3600 * 1000);
  const day = `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
  const time = `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
  let slug = `${day}-${time.replace(":", "")}`;
  for (let n = 2; fs.existsSync(path.join(dir, `${slug}.md`)); n++) slug = `${day}-${time.replace(":", "")}-${n}`;

  const front = [`date: ${day}T${time}:00+08:00`];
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
