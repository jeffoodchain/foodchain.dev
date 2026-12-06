// Create a note: pnpm note "Your note text" [--tag Thoughts] [--post tech/dynamic_programming_memo]
// Writes notes/YYYY-MM-DD-HHMM.md (Taipei time) and prints the path.
import fs from "fs";
import path from "path";

const args = process.argv.slice(2);
let post = null;
let tag = null;
const words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--post") post = args[++i];
  else if (args[i] === "--tag") tag = args[++i];
  else words.push(args[i]);
}
const text = words.join(" ").trim();
if (!text) {
  console.error('Usage: pnpm note "Your note text" [--tag Thoughts] [--post category/slug]');
  process.exit(1);
}

// Taipei is UTC+8 all year
const now = new Date(Date.now() + 8 * 3600 * 1000);
const p = (n) => String(n).padStart(2, "0");
const day = `${now.getUTCFullYear()}-${p(now.getUTCMonth() + 1)}-${p(now.getUTCDate())}`;
const time = `${p(now.getUTCHours())}:${p(now.getUTCMinutes())}`;
let slug = `${day}-${time.replace(":", "")}`;
let n = 2;
while (fs.existsSync(path.join("notes", `${slug}.md`))) slug = `${day}-${time.replace(":", "")}-${n++}`;

const front = [`date: ${day}T${time}:00+08:00`];
if (tag) front.push(`tag: ${tag}`);
if (post) front.push(`post: ${post}`);
const file = path.join("notes", `${slug}.md`);
fs.mkdirSync("notes", { recursive: true });
fs.writeFileSync(file, `---\n${front.join("\n")}\n---\n\n${text}\n`);
console.log(`Created ${file}`);
