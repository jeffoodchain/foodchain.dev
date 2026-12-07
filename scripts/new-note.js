// Create a note: pnpm note "Your note text" [--post tech/dynamic_programming_memo]
// Writes notes/YYYY-MM-DD-HHMM.md (Taipei time) and prints the path.
import { writeNote, postKey } from "./note-lib.js";

const args = process.argv.slice(2);
let post = null;
const words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--post") post = args[++i];
  else words.push(args[i]);
}
const text = words.join(" ").trim();
if (!text) {
  console.error('Usage: pnpm note "Your note text" [--post category/slug]');
  process.exit(1);
}
const key = postKey(post);
if (post && !key) console.warn(`Warning: no post "${post}" in posts/; the note is saved without the link`);
console.log(`Created ${writeNote({ text, post: key }).file}`);
