// The GitHub REST API, straight from the browser (api.github.com allows CORS).
// The editor publishes by committing to the repository; the push to main
// starts the normal deploy workflow, exactly like a commit from a laptop.

const API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// base64 <-> UTF-8 text and bytes
export function decodeBase64Text(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export class GitHub {
  constructor({ token, repo, branch = "main" }) {
    this.token = token;
    this.repo = repo;
    this.branch = branch;
  }

  async req(method, path, body) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try {
        const j = await res.json();
        if (j.message) msg = `${j.message} (${res.status})`;
      } catch (_) {}
      throw new GitHubError(msg, res.status);
    }
    return res.status === 204 ? null : res.json();
  }

  user() {
    return this.req("GET", "/user");
  }

  async headSha() {
    const ref = await this.req("GET", `/repos/${this.repo}/git/ref/heads/${encodeURIComponent(this.branch)}`);
    return ref.object.sha;
  }

  // Every file at the tip of the branch: Map(path -> blob sha)
  async files() {
    const head = await this.headSha();
    const tree = await this.req("GET", `/repos/${this.repo}/git/trees/${head}?recursive=1`);
    const map = new Map();
    for (const e of tree.tree) if (e.type === "blob") map.set(e.path, e.sha);
    return { head, map };
  }

  async readText(path) {
    const enc = path.split("/").map(encodeURIComponent).join("/");
    const f = await this.req("GET", `/repos/${this.repo}/contents/${enc}?ref=${encodeURIComponent(this.branch)}`);
    return { text: decodeBase64Text(f.content), sha: f.sha };
  }

  // One commit on the branch with every change in it.
  //   files: [{ path, text }] or [{ path, base64 }]   deletes: [path]
  // The branch only moves forward: if someone pushed meanwhile, the commit is
  // rebuilt on top of the new tip (our files win, nothing else is touched).
  async commit({ message, files = [], deletes = [] }) {
    const blobs = [];
    for (const f of files) {
      if (f.base64 != null) {
        const b = await this.req("POST", `/repos/${this.repo}/git/blobs`, { content: f.base64, encoding: "base64" });
        blobs.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
      } else {
        blobs.push({ path: f.path, mode: "100644", type: "blob", content: f.text });
      }
    }
    const removed = deletes.map((path) => ({ path, mode: "100644", type: "blob", sha: null }));

    for (let attempt = 0; ; attempt++) {
      const head = await this.headSha();
      const parent = await this.req("GET", `/repos/${this.repo}/git/commits/${head}`);
      const tree = await this.req("POST", `/repos/${this.repo}/git/trees`, { base_tree: parent.tree.sha, tree: [...blobs, ...removed] });
      const commit = await this.req("POST", `/repos/${this.repo}/git/commits`, { message, tree: tree.sha, parents: [head] });
      try {
        await this.req("PATCH", `/repos/${this.repo}/git/refs/heads/${encodeURIComponent(this.branch)}`, { sha: commit.sha, force: false });
        return commit;
      } catch (err) {
        // 422: not a fast-forward (the branch moved); try again on the new tip
        if (err.status !== 422 || attempt >= 2) throw err;
      }
    }
  }
}
