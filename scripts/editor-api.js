// The editor's file access, served by `pnpm dev` under /__editor/.
//
// The editor runs only on this computer: it reads and writes posts/, notes/
// and drafts/ in this folder, and Publish can commit and push the file with
// your own git. Requests are refused unless they come from this computer and
// from the editor page itself (another website cannot send them).
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const run = promisify(execFile);
const ROOT = process.cwd();
const DRAFTS = "drafts"; // gitignored: drafts never reach the public repo
const DRAFT_IMG = path.join(DRAFTS, "img");
const MAX_BODY = 30 * 1024 * 1024;

const POST_RE = /^posts\/(?!img\/)[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*\.md$/;
const NOTE_RE = /^notes\/(?!readme)[A-Za-z0-9][A-Za-z0-9._-]*\.md$/i;
const DRAFT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const IMG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(png|jpe?g|gif|webp|svg|avif)$/i;

const isLoopback = (addr) => addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("Too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf-8")) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function titleOf(text) {
  const m = text.match(/^---\n[\s\S]*?^title:\s*(.+?)\s*$/m);
  return m ? m[1].replace(/^["']|["']$/g, "") : "";
}

function listMd(dir, re) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const rel = path.posix.join(d.split(path.sep).join("/"), e.name);
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (re.test(rel)) out.push(rel);
    }
  };
  walk(dir);
  return out;
}

async function git(args) {
  const { stdout, stderr } = await run("git", args, { cwd: ROOT, maxBuffer: 4 * 1024 * 1024 });
  return `${stdout}${stderr}`.trim();
}

// Publish: write the file (and its pictures), then optionally commit just
// those paths and push. Pushing happens only from a clean, up-to-date main.
async function publish(body) {
  const { path: file, text, deletes = [], images = [], commit = false, message = "" } = body;
  if (!POST_RE.test(file) && !NOTE_RE.test(file)) throw new Error(`Not a post or note path: ${file}`);
  if (typeof text !== "string" || !text.trim()) throw new Error("Nothing to publish");
  for (const d of deletes) if (!POST_RE.test(d)) throw new Error(`Cannot delete ${d}`);
  for (const name of images) if (!IMG_RE.test(name)) throw new Error(`Bad picture name ${name}`);

  const log = [];
  let branch = "";
  if (commit) {
    branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
    if (branch !== "main") throw new Error(`Git is on "${branch}", not main. Switch to main, or untick "Commit and push".`);
  }

  // pictures: drafts/img/x.png -> posts/img/x.png
  const added = [file];
  for (const name of images) {
    const from = path.join(DRAFT_IMG, name);
    const to = path.join("posts", "img", name);
    if (fs.existsSync(to)) continue;
    if (!fs.existsSync(from)) throw new Error(`Picture not found: ${name}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    added.push(`posts/img/${name}`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const removed = [];
  for (const d of deletes) {
    if (d !== file && fs.existsSync(d)) {
      fs.unlinkSync(d);
      removed.push(d);
    }
  }
  log.push(`Wrote ${added.join(", ")}${removed.length ? `; removed ${removed.join(", ")}` : ""}`);

  let pushed = false;
  let sha = "";
  if (commit) {
    await git(["add", "--", ...added]);
    // a moved post: the old file's deletion goes in too, if git knew it
    const tracked = [];
    for (const d of removed) {
      try {
        await git(["ls-files", "--error-unmatch", "--", d]);
        tracked.push(d);
      } catch (_) {}
    }
    // commit only these paths, whatever else is staged; nothing new = no commit
    const changed = await git(["status", "--porcelain", "--", ...added, ...tracked]);
    if (!changed) {
      log.push("No changes to commit (the file was already the same).");
      return { ok: true, path: file, pushed: false, sha: "", log: log.join("\n") };
    }
    log.push(await git(["commit", "-m", message || `Publish ${file}`, "--only", "--", ...added, ...tracked]));
    sha = await git(["rev-parse", "HEAD"]);
    try {
      log.push(await git(["push", "origin", "main"]));
      pushed = true;
    } catch (err) {
      log.push(String(err.stderr || err.message).trim());
      throw Object.assign(new Error(`Saved and committed, but the push failed. Run "git pull --rebase && git push" in the terminal.\n\n${log.join("\n")}`), { partial: true });
    }
  }
  return { ok: true, path: file, pushed, sha, log: log.join("\n") };
}

export function editorApi(req, res, url) {
  if (!url.pathname.startsWith("/__editor/")) return false;

  // only this computer, only the editor page (no other site, no DNS tricks)
  const host = String(req.headers.host || "").replace(/:\d+$/, "");
  if (!isLoopback(req.socket.remoteAddress) || !["localhost", "127.0.0.1", "[::1]"].includes(host)) {
    send(res, 403, { error: "The editor works only on this computer (localhost)." });
    return true;
  }
  if (req.method !== "GET" && req.headers["x-editor"] !== "1") {
    send(res, 403, { error: "Not from the editor" });
    return true;
  }

  const route = url.pathname.slice("/__editor/".length);
  (async () => {
    try {
      // drafts/img/<name>: pictures pasted into a draft
      if ((req.method === "GET" || req.method === "HEAD") && route.startsWith("img/")) {
        const name = decodeURIComponent(route.slice(4));
        const file = path.join(DRAFT_IMG, name);
        if (!IMG_RE.test(name) || !fs.existsSync(file)) return send(res, 404, { error: "not found" });
        const ext = path.extname(name).slice(1).toLowerCase().replace("jpg", "jpeg").replace("svg", "svg+xml");
        res.writeHead(200, { "Content-Type": `image/${ext}`, "Cache-Control": "no-store" });
        if (req.method === "HEAD") return res.end();
        return fs.createReadStream(file).pipe(res);
      }

      if (req.method === "GET" && route === "files") {
        const posts = listMd("posts", POST_RE).map((p) => ({ path: p, title: titleOf(fs.readFileSync(p, "utf-8")) }));
        const notes = listMd("notes", NOTE_RE).map((p) => ({ path: p, title: "" }));
        const drafts = fs.existsSync(DRAFTS)
          ? fs
              .readdirSync(DRAFTS)
              .filter((f) => f.endsWith(".json"))
              .map((f) => {
                const id = f.slice(0, -5);
                try {
                  const d = JSON.parse(fs.readFileSync(path.join(DRAFTS, f), "utf-8"));
                  return { id, title: d.label || id, savedAt: d.savedAt || "" };
                } catch (_) {
                  return { id, title: id, savedAt: "" };
                }
              })
              .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
          : [];
        return send(res, 200, { posts, notes, drafts });
      }

      if (req.method === "GET" && route === "file") {
        const p = url.searchParams.get("path") || "";
        if (!POST_RE.test(p) && !NOTE_RE.test(p)) return send(res, 400, { error: "Not a post or note" });
        if (!fs.existsSync(p)) return send(res, 404, { error: `${p} not found` });
        return send(res, 200, { path: p, text: fs.readFileSync(p, "utf-8") });
      }

      if (route === "draft") {
        const id = url.searchParams.get("id") || "";
        if (!DRAFT_RE.test(id)) return send(res, 400, { error: "Bad draft id" });
        const file = path.join(DRAFTS, `${id}.json`);
        if (req.method === "GET") {
          if (!fs.existsSync(file)) return send(res, 404, { error: "No such draft" });
          return send(res, 200, JSON.parse(fs.readFileSync(file, "utf-8")));
        }
        if (req.method === "PUT") {
          const draft = await readBody(req);
          fs.mkdirSync(DRAFTS, { recursive: true });
          fs.writeFileSync(file, JSON.stringify({ ...draft, savedAt: new Date().toISOString() }, null, 2));
          return send(res, 200, { ok: true });
        }
        if (req.method === "DELETE") {
          if (fs.existsSync(file)) fs.unlinkSync(file);
          return send(res, 200, { ok: true });
        }
      }

      if (req.method === "POST" && route === "image") {
        const { name, base64 } = await readBody(req);
        if (!IMG_RE.test(name || "")) return send(res, 400, { error: "Bad picture name" });
        fs.mkdirSync(DRAFT_IMG, { recursive: true });
        fs.writeFileSync(path.join(DRAFT_IMG, name), Buffer.from(String(base64 || ""), "base64"));
        return send(res, 200, { ok: true, name });
      }

      if (req.method === "POST" && route === "publish") {
        return send(res, 200, await publish(await readBody(req)));
      }

      if (req.method === "GET" && route === "git") {
        let branch = "";
        let changes = "";
        try {
          branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
          changes = await git(["status", "--porcelain", "--", "posts", "notes"]);
        } catch (_) {}
        return send(res, 200, { branch, changes });
      }

      send(res, 404, { error: "Unknown editor request" });
    } catch (err) {
      send(res, 500, { error: err.message || String(err), partial: !!err.partial });
    }
  })();
  return true;
}
