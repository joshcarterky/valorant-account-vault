"""
Update checker / installer backed by GitHub Releases.

Flow
----
1. check()     -> GET /repos/{UPDATE_REPO}/releases/latest, compare the tag
                  (e.g. "v1.3.0") with version.__version__.
2. download()  -> stream the installer asset to %TEMP%, then verify its
                  SHA-256 against the "<installer>.sha256" asset published in
                  the same release. A release without a hash file is refused.
3. install()   -> start the Inno Setup installer silently; the caller then
                  closes the app so the installer can replace its files.
                  installer.iss relaunches the app after a silent install.

Standard library only (urllib + hashlib), HTTPS only. On Windows the ssl
module validates against the OS certificate store, so no certifi bundle is
needed in the PyInstaller build.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import subprocess
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

from vault_app.version import __version__

_log = logging.getLogger(__name__)

# "owner/repo" of the public GitHub repository that hosts releases.
# Empty string disables update checks.
UPDATE_REPO = "joshcarterky/valorant-account-vault"

INSTALLER_ASSET = "ValorantAccountVault_Setup.exe"
HASH_ASSET = INSTALLER_ASSET + ".sha256"

_API_URL = "https://api.github.com/repos/{repo}/releases/latest"
_TIMEOUT = 15
_CHUNK = 256 * 1024
_MAX_INSTALLER_BYTES = 300 * 1024 * 1024
_USER_AGENT = f"ValorantAccountVault/{__version__}"


def parse_version(text: str) -> tuple[int, ...] | None:
    """'v1.2.3' / '1.2' -> (1, 2, 3) / (1, 2, 0). None if not a plain version."""
    m = re.fullmatch(r"v?(\d+)(?:\.(\d+))?(?:\.(\d+))?", (text or "").strip())
    if not m:
        return None
    return tuple(int(g or 0) for g in m.groups())


def is_newer(remote: str, local: str = __version__) -> bool:
    r, l = parse_version(remote), parse_version(local)
    return bool(r and l and r > l)


def _request(url: str, accept: str = "application/octet-stream"):
    if not url.startswith("https://"):
        raise ValueError("Refusing non-HTTPS URL")
    req = urllib.request.Request(url, headers={"User-Agent": _USER_AGENT, "Accept": accept})
    return urllib.request.urlopen(req, timeout=_TIMEOUT)


class Updater:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._release: dict | None = None
        self._state = {"state": "idle", "downloaded": 0, "total": 0, "error": ""}
        self._installer_path: Path | None = None

    # ── check ────────────────────────────────────────────────────────────────
    def check(self) -> dict:
        info = {"current_version": __version__, "configured": bool(UPDATE_REPO)}
        if not UPDATE_REPO:
            return {**info, "update_available": False}
        try:
            with _request(_API_URL.format(repo=UPDATE_REPO), "application/vnd.github+json") as resp:
                rel = json.load(resp)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:   # repo has no published release yet
                return {**info, "update_available": False}
            raise

        tag = rel.get("tag_name", "")
        assets = {a.get("name"): a for a in rel.get("assets", [])}
        inst, sha = assets.get(INSTALLER_ASSET), assets.get(HASH_ASSET)
        available = is_newer(tag) and bool(inst and sha) and not rel.get("draft") and not rel.get("prerelease")
        if is_newer(tag) and not (inst and sha):
            _log.warning("Release %s is missing %s or %s; ignoring", tag, INSTALLER_ASSET, HASH_ASSET)

        with self._lock:
            self._release = {
                "version": tag.lstrip("v"),
                "installer_url": inst.get("browser_download_url") if inst else "",
                "installer_size": int(inst.get("size") or 0) if inst else 0,
                "hash_url": sha.get("browser_download_url") if sha else "",
                "notes": (rel.get("body") or "")[:4000],
            } if available else None

        return {
            **info,
            "update_available": available,
            "latest_version": tag.lstrip("v"),
            "notes": (rel.get("body") or "")[:4000],
            "page_url": rel.get("html_url", ""),
        }

    # ── download ─────────────────────────────────────────────────────────────
    def start_download(self) -> bool:
        with self._lock:
            if not self._release or self._state["state"] == "downloading":
                return False
            self._state = {"state": "downloading", "downloaded": 0,
                           "total": self._release["installer_size"], "error": ""}
            release = dict(self._release)
        threading.Thread(target=self._download, args=(release,), daemon=True).start()
        return True

    def pending_release(self) -> dict | None:
        """The release that check() found newer, if any (version, urls, notes)."""
        with self._lock:
            return dict(self._release) if self._release else None

    def status(self) -> dict:
        with self._lock:
            return dict(self._state)

    def _set(self, **kw) -> None:
        with self._lock:
            self._state.update(kw)

    def _download(self, rel: dict) -> None:
        try:
            with _request(rel["hash_url"]) as resp:
                # Accept "<hex>" or "<hex>  filename" (sha256sum / certutil style)
                m = re.search(r"\b([0-9a-fA-F]{64})\b", resp.read(4096).decode("utf-8", "replace"))
            if not m:
                raise ValueError("Release hash file is malformed")
            expected = m.group(1).lower()

            dest_dir = Path(tempfile.gettempdir()) / "ValorantAccountVault_update"
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / f"ValorantAccountVault_Setup_{rel['version']}.exe"
            part = dest.with_suffix(".part")

            h, done = hashlib.sha256(), 0
            with _request(rel["installer_url"]) as resp, open(part, "wb") as fh:
                while True:
                    chunk = resp.read(_CHUNK)
                    if not chunk:
                        break
                    done += len(chunk)
                    if done > _MAX_INSTALLER_BYTES:
                        raise ValueError("Installer is larger than expected")
                    h.update(chunk)
                    fh.write(chunk)
                    self._set(downloaded=done)

            if h.hexdigest() != expected:
                part.unlink(missing_ok=True)
                raise ValueError("Downloaded installer failed the SHA-256 check")
            os.replace(part, dest)
            with self._lock:
                self._installer_path = dest
                self._state.update(state="ready", downloaded=done)
        except Exception as exc:
            _log.error("Update download failed: %s", exc, exc_info=True)
            self._set(state="error", error=str(exc))

    # ── install ──────────────────────────────────────────────────────────────
    def install(self) -> None:
        """Launch the verified installer. Caller must exit the app afterwards."""
        with self._lock:
            path = self._installer_path
            if self._state["state"] != "ready" or not path or not path.exists():
                raise RuntimeError("No verified update is ready to install")
        flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen(
            [str(path), "/SILENT", "/SP-", "/NOCANCEL", "/CLOSEAPPLICATIONS"],
            creationflags=flags, close_fds=True,
        )
