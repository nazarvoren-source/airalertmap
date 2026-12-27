import fs from "node:fs/promises";
import path from "node:path";

export const APK_VERSION = "2.1.0";
export const APK_NAME = "AirAlertMap-debug.apk";
const API = process.env.GITHUB_API_URL ?? "https://api.github.com";
const UPLOADS = process.env.GITHUB_UPLOAD_URL ?? "https://uploads.github.com";
const excluded = new Set(["node_modules", ".git", ".next", ".gradle", "build", "__pycache__", ".DS_Store", ".pydeps", ".android-tools", "android-local", "test-results", "playwright-report", "artifacts", "logs", "next-env.d.ts"]);
const secret = (name: string) => (name.startsWith(".env") && name !== ".env.example") || /\.(keystore|jks|pem|key|log|idsig|pyc|tsbuildinfo)$/.test(name);

export async function projectFiles(root = process.cwd(), prefix = ""): Promise<{ path: string; content: Buffer }[]> {
  const result: { path: string; content: Buffer }[] = [];
  const here = (p: string) => path.join(/* turbopackIgnore: true */ root, p);
  for (const entry of await fs.readdir(/* turbopackIgnore: true */ here(prefix), { withFileTypes: true })) {
    if (excluded.has(entry.name) || secret(entry.name)) continue;
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await projectFiles(root, relative));
    else if (entry.isFile() && (await fs.stat(/* turbopackIgnore: true */ here(relative))).size < 2_000_000)
      result.push({ path: relative.replaceAll("\\", "/"), content: await fs.readFile(/* turbopackIgnore: true */ here(relative)) });
  }
  return result;
}

class GitHubError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function publishRepository(token: string | undefined, name: string, description?: string) {
  if (!token?.trim()) throw new Error("Вставьте GitHub-токен (classic) с правами repo и workflow.");
  if (!/^[a-zA-Z0-9_.-]{2,80}$/.test(name)) throw new Error("Имя репозитория: 2–80 символов — латинские буквы, цифры, дефис.");
  const auth = { Authorization: `Bearer ${token.trim()}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "AirAlertMap" };
  async function gh(url: string, method = "GET", body?: unknown, raw?: Buffer) {
    const response = await fetch(url.startsWith("http") ? url : `${API}${url}`, {
      method, signal: AbortSignal.timeout(60_000),
      headers: { ...auth, "Content-Type": raw ? "application/vnd.android.package-archive" : "application/json" },
      body: raw ? new Uint8Array(raw) : body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let data; try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!response.ok) {
      const detail = data.errors?.map((e: { message?: string; code?: string }) => e.message ?? e.code).join(", ");
      throw new GitHubError(response.status, response.status === 401 ? "GitHub не принял токен. Создайте новый и вставьте целиком." : `GitHub (${response.status}): ${data.message ?? "ошибка"}${detail ? ` — ${detail}` : ""}`);
    }
    return data;
  }
  const missing = async <T,>(call: Promise<T>) => call.catch((e) => { if (e instanceof GitHubError && (e.status === 404 || e.status === 409)) return null; throw e; });

  const apk = await fs.readFile(path.join(process.cwd(), "public/downloads", APK_NAME));
  const user = await gh("/user");
  const base = `/repos/${user.login}/${name}`;
  // auto_init: the Git data API refuses to work in a completely empty repository.
  const repo = (await missing(gh(base))) ?? await gh("/user/repos", "POST", { name, description: description || "AirAlertMap", private: false, auto_init: true });
  const branch = repo.default_branch || "main";
  let head = await missing(gh(`${base}/git/ref/heads/${branch}`));
  if (!head) {
    await gh(`${base}/contents/.airalertmap`, "PUT", { message: "init", content: Buffer.from("AirAlertMap\n").toString("base64"), branch });
    head = await gh(`${base}/git/ref/heads/${branch}`);
  }

  // The APK is released first: it must be downloadable even if the source upload fails.
  const tag = `v${APK_VERSION}`;
  const release = (await missing(gh(`${base}/releases/tags/${tag}`))) ?? await gh(`${base}/releases`, "POST", {
    tag_name: tag, target_commitish: branch, name: `AirAlertMap ${tag}`,
    body: "Android 8.0+. Скачайте APK, разрешите установку и откройте приложение — карта загрузится сама, ничего вводить не нужно.",
  });
  for (const asset of release.assets ?? []) if (asset.name === APK_NAME) await gh(`${base}/releases/assets/${asset.id}`, "DELETE");
  const asset = await gh(`${UPLOADS}${base}/releases/${release.id}/assets?name=${APK_NAME}`, "POST", undefined, apk);

  let warning: string | null = null, files = 0;
  try {
    const all = await projectFiles();
    const upload = async (list: typeof all) => {
      const tree = [];
      for (const f of list) {
        const entry = { path: f.path, mode: f.path.endsWith(".sh") ? "100755" : "100644", type: "blob" };
        if (f.content.includes(0)) tree.push({ ...entry, sha: (await gh(`${base}/git/blobs`, "POST", { content: f.content.toString("base64"), encoding: "base64" })).sha });
        else tree.push({ ...entry, content: f.content.toString("utf8") });
      }
      const parent = (await gh(`${base}/git/ref/heads/${branch}`)).object.sha;
      const parentCommit = await gh(`${base}/git/commits/${parent}`);
      const created = await gh(`${base}/git/trees`, "POST", { base_tree: parentCommit.tree.sha, tree });
      const commit = await gh(`${base}/git/commits`, "POST", { message: `AirAlertMap ${tag}`, tree: created.sha, parents: [parent] });
      await gh(`${base}/git/refs/heads/${branch}`, "PATCH", { sha: commit.sha });
      files = list.length;
    };
    try { await upload(all); }
    catch (e) {
      if (!(e instanceof GitHubError) || ![403, 404, 422].includes(e.status)) throw e;
      // Tokens without the `workflow` scope may not write .github/workflows.
      await upload(all.filter((f) => !f.path.startsWith(".github/workflows/")));
      warning = "Исходники загружены без автосборки: у токена нет права workflow. На скачивание APK это не влияет.";
    }
  } catch (e) { warning = `APK опубликован, но исходники загрузить не удалось. ${e instanceof Error ? e.message : ""}`; }

  return { repository: repo.html_url, owner: user.login, name, apk_url: asset.browser_download_url, release_url: release.html_url, files, warning };
}
