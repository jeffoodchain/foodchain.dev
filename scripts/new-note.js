// Create a note:
//   pnpm note "Your note text" [--type idea] [--tag career,p2p] [--post tech/dynamic_programming_memo]
// Writes notes/YYYY-MM-DD-HHMM.md (Taipei time) and prints the path.
// --type: idea / question / observation (or 想法 / 問題 / 觀察); --tag can repeat.
import { writeNote, postKey, noteType, noteTags, NOTE_TYPES } from "./note-lib.js";

const args = process.argv.slice(2);
let post = null;
let typeArg = null;
const tagArgs = [];
const words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--post") post = args[++i];
  else if (args[i] === "--type") typeArg = args[++i];
  else if (args[i] === "--tag" || args[i] === "--tags") tagArgs.push(args[++i]);
  else words.push(args[i]);
}
const text = words.join(" ").trim();
if (!text) {
  console.error('Usage: pnpm note "Your note text" [--type idea|question|observation] [--tag career,p2p] [--post category/slug]');
  process.exit(1);
}
const type = noteType(typeArg);
if (typeArg && !type) {
  console.error(`Unknown type "${typeArg}". Use one of: ${Object.entries(NOTE_TYPES).map(([k, l]) => `${k} (${l.zh})`).join(", ")}`);
  process.exit(1);
}
const key = postKey(post);
if (post && !key) console.warn(`Warning: no post "${post}" in posts/; the note is saved without the link`);
console.log(`Created ${writeNote({ text, post: key, type, tags: noteTags(tagArgs.join(",")) }).file}`);
