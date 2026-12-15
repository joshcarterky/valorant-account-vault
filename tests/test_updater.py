import hashlib
from unittest import mock

from vault_app import updater


def test_parse_version():
    assert updater.parse_version("v1.3.0") == (1, 3, 0)
    assert updater.parse_version("1.2") == (1, 2, 0)
    assert updater.parse_version("v1.3.0-beta") is None
    assert updater.parse_version("") is None


def test_is_newer():
    assert updater.is_newer("v1.3.1", "1.3.0")
    assert updater.is_newer("2.0", "1.9.9")
    assert not updater.is_newer("v1.3.0", "1.3.0")
    assert not updater.is_newer("v1.2.9", "1.3.0")
    assert not updater.is_newer("garbage", "1.3.0")


def test_unconfigured_repo_does_not_hit_network(monkeypatch):
    monkeypatch.setattr(updater, "UPDATE_REPO", "")
    with mock.patch.object(updater, "_request") as req:
        r = updater.Updater().check()
    req.assert_not_called()
    assert r["update_available"] is False and r["configured"] is False


class _Resp:
    def __init__(self, data):
        self._data, self._pos = data, 0
    def read(self, n=-1):
        n = len(self._data) - self._pos if n < 0 else n
        out = self._data[self._pos:self._pos + n]; self._pos += len(out); return out
    def __enter__(self): return self
    def __exit__(self, *a): return False


def _run_download(tmp_path, payload, hash_text):
    u = updater.Updater()
    rel = {"version": "9.9.9", "installer_url": "https://x/i.exe", "installer_size": len(payload), "hash_url": "https://x/h"}
    responses = {"https://x/h": hash_text.encode(), "https://x/i.exe": payload}
    with mock.patch.object(updater, "_request", side_effect=lambda url, *a: _Resp(responses[url])), \
         mock.patch.object(updater.tempfile, "gettempdir", return_value=str(tmp_path)):
        u._download(rel)
    return u


def test_download_verifies_hash(tmp_path):
    payload = b"installer-bytes" * 1000
    u = _run_download(tmp_path, payload, hashlib.sha256(payload).hexdigest().upper() + "  ValorantAccountVault_Setup.exe")
    assert u.status()["state"] == "ready"
    assert u._installer_path.read_bytes() == payload


def test_download_rejects_bad_hash(tmp_path):
    u = _run_download(tmp_path, b"tampered", "0" * 64)
    s = u.status()
    assert s["state"] == "error" and "SHA-256" in s["error"]
    assert not list(tmp_path.rglob("*.exe"))


def test_install_refuses_without_verified_download():
    import pytest
    with pytest.raises(RuntimeError):
        updater.Updater().install()


def test_no_release_yet_is_not_an_error(monkeypatch):
    import urllib.error
    monkeypatch.setattr(updater, "UPDATE_REPO", "owner/repo")
    err = urllib.error.HTTPError("https://api.github.com", 404, "Not Found", None, None)
    with mock.patch.object(updater, "_request", side_effect=err):
        r = updater.Updater().check()
    assert r["configured"] is True and r["update_available"] is False
