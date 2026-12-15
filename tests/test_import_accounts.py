"""Account import: round-trips this app's export and reads username:password lists."""
from vault_app import api as api_mod, config, organization


def test_parse_export_round_trip():
    accs = [
        {"nickname": "BOPY#654", "username": "bopy", "password": "p: w;d ", "rank": "Silver 1",
         "email": "a@b.c", "email_password": "ep", "email_url": "https://mail", "notes": "line1\nline2"},
        {"nickname": "Second", "username": "two", "password": ""},
    ]
    text = organization.format_export_text(accs, include_password=True, include_email_password=True)
    got = organization.parse_import_text(text)
    assert got[0] == {**accs[0]}
    assert got[1]["username"] == "two" and got[1]["nickname"] == "Second"


def test_parse_export_without_passwords():
    text = organization.format_export_text([{"nickname": "N", "username": "u", "password": "secret"}])
    assert organization.parse_import_text(text) == [{"nickname": "N", "username": "u"}]


def test_parse_plain_list():
    got = organization.parse_import_text("alice:pw1\nbob ; pw:2\n\ncarol\tpw3\njunk line\n")
    assert [(a["username"], a["password"]) for a in got] == [("alice", "pw1"), ("bob", "pw:2"), ("carol", "pw3")]


def test_import_skips_existing_usernames(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_APP_DIR", tmp_path)
    monkeypatch.setattr(config, "VAULT_FILE", str(tmp_path / "vault.enc"))
    monkeypatch.setattr(config, "CONFIG_FILE", str(tmp_path / "config.json"))
    a = api_mod.VaultAPI()
    a.create_vault_unprotected()
    a.add_account("Alice", "alice", "old")
    r = a.import_accounts_text("ALICE:new\nbob:pw\nbob:dupe\n")
    assert (r["added"], r["skipped"], r["no_password"]) == (1, 2, 0)
    b = api_mod.VaultAPI()
    b.auto_unlock()
    assert sorted(x["username"] for x in b._data["accounts"]) == ["alice", "bob"]
    assert not b.import_accounts_text("nothing here")["success"]


def test_purchase_fields_saved_and_round_trip(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_APP_DIR", tmp_path)
    monkeypatch.setattr(config, "VAULT_FILE", str(tmp_path / "vault.enc"))
    monkeypatch.setattr(config, "CONFIG_FILE", str(tmp_path / "config.json"))
    a = api_mod.VaultAPI()
    a.create_vault_unprotected()
    a.add_account("N", "u", "p", purchased_from=" G2G ", purchase_price="$12", purchase_date="2026-11-20")
    acc = a._data["accounts"][0]
    assert (acc["purchased_from"], acc["purchase_price"], acc["purchase_date"]) == ("G2G", "$12", "2026-11-20")
    a.update_account(acc["id"], "N", "u", "", purchased_from="PlayerAuctions")
    assert acc["purchased_from"] == "PlayerAuctions" and acc["purchase_price"] == ""
    got = organization.parse_import_text(organization.format_export_text([{**acc, "purchase_price": "$5"}]))
    assert got[0]["purchased_from"] == "PlayerAuctions" and got[0]["purchase_price"] == "$5"
