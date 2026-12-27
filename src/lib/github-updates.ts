// Client-side mirror of backend/app/github_updates.py (spec 5.4).
export function authHeaders(token?: string) {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token.trim()}`;
  return headers;
}
export function parseVersion(tag: string) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec((tag ?? "").trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
}
export function isReleaseNewer(remoteTag: string, current: string) {
  const a = parseVersion(remoteTag), b = parseVersion(current);
  return a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])));
}
export interface GithubRelease {
  tag_name?: string; name?: string; body?: string; published_at?: string;
  assets?: { name?: string; size?: number; browser_download_url?: string }[];
}
export function apkAsset(release: GithubRelease) {
  const apks = (release.assets ?? []).filter((a) => String(a.name ?? "").toLowerCase().endsWith(".apk"));
  if (!apks.length) return null;
  return apks.find((a) => /universal|debug/i.test(String(a.name))) ?? apks[0];
}
export function describeRelease(release: GithubRelease, currentVersion: string) {
  const asset = apkAsset(release);
  return {
    tag: release.tag_name ?? "", name: release.name ?? "", body: release.body ?? "", published_at: release.published_at ?? "",
    newer: isReleaseNewer(release.tag_name ?? "", currentVersion),
    apk_name: asset?.name ?? null, apk_size_bytes: asset?.size ?? null, download_url: asset?.browser_download_url ?? null,
  };
}
export function releasePage(owner: string, repo: string, tag: string) {
  return `https://github.com/${owner}/${repo}/releases/tag/${tag}`;
}
export function errorMessage(status: number, network = false) {
  if (network) return "Нет соединения";
  if (status === 401 || status === 403) return "Токен недействителен или недостаточно прав";
  if (status === 404) return "Релиз не найден. Убедитесь, что репозиторий публичный или токен имеет доступ";
  if (status === 429) return "Слишком много запросов к GitHub. Повторите позже";
  return `GitHub вернул ошибку ${status}`;
}
