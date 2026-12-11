// Run by .github/workflows/note-from-issue.yml: turn the issue that started
// the workflow into a note. Reads the event from GITHUB_EVENT_PATH and prints
// key=value lines for GITHUB_OUTPUT (file, slug, post, skipped_post).
//
// The issue body is either the "Note" form (### Note / ### Type / ### Tags /
// ### Linked post) or plain text. An empty body uses the title instead.
import fs from "fs";
import { writeNote, postKey, noteType, noteTags } from "./note-lib.js";

const { issue } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf-8"));
const body = (issue.body || "").replace(/\r\n/g, "\n");

// Form sections: "### Heading\n\ncontent" ("_No response_" when left empty)
const sections = {};
for (const m of body.matchAll(/^### (.+)\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)) {
  const value = m[2].trim();
  sections[m[1].trim().toLowerCase()] = value === "_No response_" ? "" : value;
}
const isForm = "note" in sections;
let text = isForm ? sections.note : body.trim();
const linked = isForm ? Object.entries(sections).find(([k]) => k.startsWith("linked post"))?.[1] || "" : "";
const type = isForm ? noteType(sections.type) : null;
const tags = isForm ? noteTags(sections.tags) : [];
if (!text) text = issue.title.replace(/^note\b[:：\s-]*/i, "").trim();
if (!text) {
  console.error("The issue has no note text");
  process.exit(1);
}

const post = postKey(linked);
const { file, slug } = writeNote({ text, post, type, tags, when: new Date(issue.created_at) });
console.log(`file=${file}`);
console.log(`slug=${slug}`);
console.log(`post=${post || ""}`);
console.log(`skipped_post=${linked && !post ? linked.replace(/\n/g, " ") : ""}`);
