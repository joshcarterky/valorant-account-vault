"""What's New: notes saved before an in-app update show once, only on the new version."""
from vault_app import api as api_mod, config
from vault_app.version import __version__


def _api(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_APP_DIR", tmp_path)
    monkeypatch.setattr(config, "CONFIG_FILE", str(tmp_path / "config.json"))
    return api_mod.VaultAPI()


def test_whats_new_shows_once(tmp_path, monkeypatch):
    a = _api(tmp_path, monkeypatch)
    a._updater._release = {"version": __version__, "notes": "- New import button"}
    monkeypatch.setattr(a._updater, "install", lambda: None)
    a.install_update()

    b = _api(tmp_path, monkeypatch)  # the app after relaunch
    r = b.get_whats_new()
    assert r["show"] and r["notes"] == "- New import button" and r["version"] == __version__
    assert not _api(tmp_path, monkeypatch).get_whats_new()["show"]


def test_whats_new_skipped_if_update_did_not_land(tmp_path, monkeypatch):
    a = _api(tmp_path, monkeypatch)
    a._cfg["whats_new"] = {"version": "99.0.0", "notes": "x"}
    assert not a.get_whats_new()["show"]
    assert "whats_new" not in config.load_config()
