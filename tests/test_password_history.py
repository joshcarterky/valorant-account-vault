"""Password history: old Riot passwords are kept (encrypted, in the vault) and offered for reuse."""
from vault_app import api as api_mod, config, organization


def test_remember_old_password_dedupes_and_caps():
    acc = {"password": "p0"}
    for i in range(1, 15):
        organization.remember_old_password(acc, f"p{i}")
        acc["password"] = f"p{i}"
    organization.remember_old_password(acc, "p14")  # unchanged: no entry
    hist = [h["password"] for h in acc["password_history"]]
    assert hist == [f"p{i}" for i in range(13, 3, -1)]  # newest first, 10 kept


def test_past_passwords_via_api(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_APP_DIR", tmp_path)
    monkeypatch.setattr(config, "VAULT_FILE", str(tmp_path / "vault.enc"))
    monkeypatch.setattr(config, "CONFIG_FILE", str(tmp_path / "config.json"))
    a = api_mod.VaultAPI()
    a.create_vault_unprotected()
    a.add_account("One", "one", "shared")
    a.add_account("Two", "two", "shared")
    acc_id = a._data["accounts"][0]["id"]
    a.update_account(acc_id, "One", "one", "fresh")
    got = a.get_past_passwords()["passwords"]
    assert sorted(p["password"] for p in got) == ["fresh", "shared"]   # distinct
    assert all("password_history" not in x for x in a.get_accounts())  # never sent with the list
