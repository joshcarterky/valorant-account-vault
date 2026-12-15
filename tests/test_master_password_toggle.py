"""Optional master password: add it to a no-password vault, remove it, add it again.
Regression: add_password failed on auto-key vaults (1 PBKDF2 iteration) because
change_password always decrypted with 600k iterations."""
from vault_app import api as api_mod, config


def test_add_remove_add_master_password(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_APP_DIR", tmp_path)
    monkeypatch.setattr(config, "VAULT_FILE", str(tmp_path / "vault.enc"))
    monkeypatch.setattr(config, "CONFIG_FILE", str(tmp_path / "config.json"))

    a = api_mod.VaultAPI()
    assert a.create_vault_unprotected()["success"]
    assert a.add_password("hunter22")["success"]
    assert a._cfg["protected"] is True and a._cfg["auto_key"] == ""

    b = api_mod.VaultAPI()  # fresh start, like reopening the app
    assert not b.unlock_vault("wrong-pw")["success"]
    assert b.unlock_vault("hunter22")["success"]
    assert b.remove_password("hunter22")["success"]

    c = api_mod.VaultAPI()
    assert c.auto_unlock()["success"]
    assert c.add_password("second1")["success"]
    assert api_mod.VaultAPI().unlock_vault("second1")["success"]
