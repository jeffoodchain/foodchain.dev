// Writing front matter the way build.js reads it (front-matter / js-yaml).

// A YAML scalar: plain when that is safe, otherwise a double-quoted string
// (JSON strings are valid YAML double-quoted scalars).
export function yamlScalar(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const s = String(value ?? "");
  const plainSafe =
    s !== "" &&
    s === s.trim() &&
    !/^[-?:,\[\]{}#&*!|>'"%@`]/.test(s) &&
    !/: |\s#|:$/.test(s) &&
    !/[\n\r\t]/.test(s) &&
    !/^(true|false|yes|no|on|off|null|~)$/i.test(s) &&
    !/^[-+]?(\d[\d_]*(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s);
  return plainSafe ? s : JSON.stringify(s);
}

export function yamlValue(value) {
  if (Array.isArray(value)) return `[${value.map(yamlScalar).join(", ")}]`;
  if (value && typeof value === "object" && !(value instanceof Date)) return JSON.stringify(value);
  return yamlScalar(value);
}

// [[key, value], ...] -> "---\n...\n---\n\n"; empty values are left out.
export function frontMatter(entries) {
  const lines = entries
    .filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${yamlValue(v)}`);
  return `---\n${lines.join("\n")}\n---\n\n`;
}

// YYYY-MM-DD for a post's date (a Date from js-yaml is midnight UTC)
export function ymd(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const m = String(value || "").match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : "";
}

const p2 = (n) => String(n).padStart(2, "0");

// Now in Taipei time (UTC+8 all year): { day: "2026-12-14", time: "10:22" }
export function taipeiNow(when = new Date()) {
  const t = new Date(when.getTime() + 8 * 3600 * 1000);
  return {
    day: `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`,
    time: `${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}`,
  };
}

// A file name from a title: lowercase ASCII words joined by "-"
export function slugFromTitle(title) {
  return String(title || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}
