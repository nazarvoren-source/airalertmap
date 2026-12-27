"""GitHub Releases update/download logic (spec 5.4). Mirrors the client implementation in mobile/src/lib/github-updates.ts.

The token is only ever added to an Authorization header for api.github.com. It is never logged or sent to our backend.
"""
import re

API = "https://api.github.com"
SEMVER = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)")


def auth_headers(token=None, accept="application/vnd.github+json"):
    headers = {"Accept": accept, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "AirAlertMap"}
    if token:
        headers["Authorization"] = f"Bearer {token.strip()}"
    return headers


def latest_release_url(owner, repo):
    return f"{API}/repos/{owner}/{repo}/releases/latest"


def parse_version(tag):
    match = SEMVER.match((tag or "").strip())
    return tuple(int(n) for n in match.groups()) if match else (0, 0, 0)


def is_newer(remote_tag, current_version):
    return parse_version(remote_tag) > parse_version(current_version)


def apk_asset(release):
    """Pick the .apk asset; prefer an arm64/universal debug build."""
    assets = [a for a in release.get("assets", []) if str(a.get("name", "")).lower().endswith(".apk")]
    if not assets:
        return None
    for candidate in assets:
        if "universal" in candidate["name"].lower() or "debug" in candidate["name"].lower():
            return candidate
    return assets[0]


def release_page(owner, repo, tag):
    return f"https://github.com/{owner}/{repo}/releases/tag/{tag}"


def error_message(status, network_error=False):
    if network_error:
        return "Нет соединения"
    if status in (401, 403):
        return "Токен недействителен или недостаточно прав"
    if status == 404:
        return "Релиз не найден. Убедитесь, что репозиторий публичный или токен имеет доступ"
    if status == 429:
        return "Слишком много запросов к GitHub. Повторите позже"
    return f"GitHub вернул ошибку {status}"


def describe(release, current_version):
    asset = apk_asset(release)
    return {
        "tag": release.get("tag_name"), "name": release.get("name"), "body": release.get("body", ""),
        "published_at": release.get("published_at"), "newer": is_newer(release.get("tag_name"), current_version),
        "apk_name": asset.get("name") if asset else None,
        "apk_size_bytes": asset.get("size") if asset else None,
        "download_url": asset.get("browser_download_url") if asset else None,
    }
