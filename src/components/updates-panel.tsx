"use client";
import { useState } from "react";
import { RefreshCw, Download, Eye, EyeOff, Copy, Check, ExternalLink, KeyRound, ChevronDown, Info, GitBranch as Github } from "lucide-react";
import { Modal } from "./ui";
import { authHeaders, describeRelease, errorMessage, isReleaseNewer, releasePage } from "@/lib/github-updates";

const CURRENT_VERSION = "2.1.0";
// Owner/repo default; overridable in Settings so any fork can serve its own releases.
const DEFAULT_OWNER = process.env.NEXT_PUBLIC_GITHUB_OWNER ?? "";
const DEFAULT_REPO = process.env.NEXT_PUBLIC_GITHUB_REPO ?? "";

interface ReleaseInfo { tag: string; name: string; body: string; published_at: string; newer: boolean; apk_name: string | null; apk_size_bytes: number | null; download_url: string | null }

// Spec 5.4: the token stays on the device, is used only against api.github.com and is never sent to our backend.
export default function UpdatesPanel({ onClose, owner: initialOwner, repo: initialRepo }: { onClose: () => void; owner?: string; repo?: string }) {
  const [token, setToken] = useState(() => localStorage.getItem("airguard-github-token") ?? "");
  const [visible, setVisible] = useState(false);
  const [owner, setOwner] = useState(initialOwner ?? localStorage.getItem("airguard-gh-owner") ?? DEFAULT_OWNER);
  const [repo, setRepo] = useState(initialRepo ?? localStorage.getItem("airguard-gh-repo") ?? DEFAULT_REPO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [copied, setCopied] = useState("");
  const [showHelp, setShowHelp] = useState(false);

  async function check() {
    setBusy(true); setError(""); setRelease(null);
    if (!owner || !repo) { setError("Укажите владельца и имя репозитория"); setBusy(false); return; }
    localStorage.setItem("airguard-github-token", token);
    localStorage.setItem("airguard-gh-owner", owner);
    localStorage.setItem("airguard-gh-repo", repo);
    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, { headers: authHeaders(token) });
      if (!response.ok) throw new Error(errorMessage(response.status));
      const data = await response.json();
      setRelease(describeRelease(data, CURRENT_VERSION));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : errorMessage(0, true));
    } finally { setBusy(false); }
  }

  async function copy(value: string, label: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(""), 1500);
  }

  return (
    <Modal title="Обновления и скачивание APK" subtitle={`Текущая версия ${CURRENT_VERSION} · GitHub Releases`} onClose={onClose}>
      <div className="updates-grid">
        <div className="field-row">
          <label className="field-label">Владелец<input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="your-github-user" /></label>
          <label className="field-label">Репозиторий<input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="airalertmap" /></label>
        </div>
        <label className="field-label">GitHub Token
          <div className="token-field">
            <KeyRound size={16} />
            <input type={visible ? "text" : "password"} value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_… (необязательно)" autoComplete="off" />
            <button className="icon-button" type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Скрыть токен" : "Показать токен"}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
        </label>
        <p className="field-hint">Токен нужен для доступа к приватным релизам. Для публичных релизов можно оставить пустым. Токен хранится только на этом устройстве и не передаётся на сервер.</p>
        <button className="text-link" type="button" onClick={() => setShowHelp(!showHelp)}>Как получить токен <ChevronDown size={13} /></button>
        {showHelp && (
          <ol className="help-steps">
            <li>Откройте <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer">github.com/settings/tokens</a></li>
            <li>Generate new token → Generate new token (classic)</li>
            <li>В поле Note введите <code>airalertmap-download</code></li>
            <li>Выберите срок действия (можно No expiration)</li>
            <li>Отметьте <code>repo</code> (или fine-grained: репозиторий + Contents: Read)</li>
            <li>Нажмите Generate token и скопируйте его — он показывается один раз</li>
            <li>Вставьте сюда и нажмите «Проверить обновления»</li>
          </ol>
        )}
        <div className="updates-actions">
          <button className="primary-button" onClick={check} disabled={busy}><RefreshCw size={16} className={busy ? "spin" : ""} />{busy ? "Проверяем…" : "Проверить обновления"}</button>
          <a className="secondary-button" href="https://github.com/settings/tokens" target="_blank" rel="noreferrer"><Github size={15} />Создать токен<ExternalLink size={12} /></a>
        </div>
        {error && <div className="notice red"><Info size={17} /><span>{error}</span></div>}
        {release && (
          <div className={`release-card ${release.newer ? "newer" : ""}`}>
            <div>
              <strong>{release.tag}</strong>
              <span className="muted">{release.name} · {release.published_at?.slice(0, 10)}</span>
            </div>
            {release.newer ? <span className="badge green">Доступна новая версия</span> : <span className="badge">У вас последняя версия</span>}
            <p className="release-notes">{release.body || "Без описания изменений"}</p>
            {release.apk_name && <div className="release-asset"><span>{release.apk_name}</span><span className="muted">{release.apk_size_bytes ? `${(release.apk_size_bytes / 1048576).toFixed(1)} МБ` : ""}</span></div>}
            <div className="release-actions">
              {release.download_url && <a className="primary-button" href={release.download_url} target="_blank" rel="noreferrer"><Download size={16} />Скачать APK</a>}
              <a className="secondary-button" href={releasePage(owner, repo, release.tag)} target="_blank" rel="noreferrer">Страница релиза<ExternalLink size={12} /></a>
              <button className="icon-button" onClick={() => copy(releasePage(owner, repo, release.tag), "link")} aria-label="Скопировать ссылку">{copied === "link" ? <Check size={16} /> : <Copy size={16} />}</button>
            </div>
          </div>
        )}
        <div className="notice"><Info size={17} /><span>Репозиторий ещё не создан? Откройте «Скачать APK» → «GitHub». APK из приватного репозитория скачивайте со страницы релиза, войдя в GitHub.</span></div>
      </div>
    </Modal>
  );
}
