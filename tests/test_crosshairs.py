"""Plain assert-based checks for the Crosshair Vault data layer.

Run directly:
    python tests/test_crosshairs.py
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import crosshairs, vault  # noqa: E402

CYAN = "0;P;c;5;h;0;f;0;0l;4;0o;2;0a;1;0f;0;1b;0"
DOT = "0;P;c;1;d;1;z;3;0b;0;1b;0"


def _data():
    d = vault._empty_vault_v2()
    d["accounts"] = [{"id": "acc-1", "nickname": "Main"}, {"id": "acc-2", "nickname": "Alt"}]
    return d


def test_code_is_stored_exactly_as_pasted():
    d = _data()
    xh = crosshairs.save_crosshair(d, {"name": "Cyan", "code": "  " + CYAN + "\n"})
    assert xh["code"] == CYAN, "only outer whitespace may be trimmed"
    odd = "0;P;c;5;zz;9;Q;1"  # unknown keys must be kept verbatim
    xh2 = crosshairs.save_crosshair(d, {"name": "Odd", "code": odd})
    assert xh2["code"] == odd
    print("test_code_is_stored_exactly_as_pasted: OK")


def test_validation():
    for bad in ("", "   "):
        try:
            crosshairs.check_code(crosshairs.normalize_code(bad))
            raise AssertionError("empty code must be rejected")
        except crosshairs.CrosshairError:
            pass
    assert crosshairs.check_code(CYAN) is None
    assert crosshairs.check_code("hello world") is not None   # warn, don't block
    assert crosshairs.check_code("1;P;c;5") is not None       # unusual version
    assert crosshairs.check_code("0;A;c;5") is not None       # no primary section
    try:
        crosshairs.save_crosshair(_data(), {"name": "", "code": CYAN})
        raise AssertionError("empty name must be rejected")
    except crosshairs.CrosshairError:
        pass
    print("test_validation: OK")


def test_duplicates_and_tags():
    d = _data()
    a = crosshairs.save_crosshair(d, {"name": "A", "code": CYAN, "tags": ["pro", "Pro", " vandal ", ""]})
    assert a["tags"] == ["pro", "vandal"]
    assert crosshairs.find_duplicate(d, CYAN + ";")["id"] == a["id"]
    assert crosshairs.find_duplicate(d, CYAN, exclude_id=a["id"]) is None
    assert crosshairs.find_duplicate(d, DOT) is None
    print("test_duplicates_and_tags: OK")


def test_delete_clears_account_links():
    d = _data()
    a = crosshairs.save_crosshair(d, {"name": "A", "code": CYAN})
    b = crosshairs.save_crosshair(d, {"name": "B", "code": DOT})
    crosshairs.set_account_crosshair(d, "acc-1", a["id"])
    crosshairs.set_account_crosshair(d, "acc-2", b["id"])
    assert crosshairs.delete_crosshairs(d, [a["id"]]) == 1
    assert d["accounts"][0]["crosshair_id"] is None
    assert d["accounts"][1]["crosshair_id"] == b["id"]
    try:
        crosshairs.set_account_crosshair(d, "acc-1", "missing")
        raise AssertionError("linking a missing crosshair must fail")
    except crosshairs.CrosshairError:
        pass
    print("test_delete_clears_account_links: OK")


def test_export_import_round_trip():
    d = _data()
    crosshairs.save_crosshair(d, {"name": "A", "code": CYAN, "tags": ["pro"], "favorite": True})
    crosshairs.save_crosshair(d, {"name": "B", "code": DOT})
    exported = json.dumps(crosshairs.export_payload(d))

    fresh = _data()
    r = crosshairs.import_text(fresh, exported)
    assert r == {"added": 2, "duplicates": 0, "invalid": 0}, r
    assert [x["code"] for x in fresh["crosshairs"]] == [CYAN, DOT]
    assert fresh["crosshairs"][0]["tags"] == ["pro"] and fresh["crosshairs"][0]["favorite"] is True

    r2 = crosshairs.import_text(fresh, exported)
    assert r2["added"] == 0 and r2["duplicates"] == 2

    plain = f"# my list\nTenZ: {CYAN}\nDotty | 0;P;d;1\n0;P;c;7\n"
    r3 = crosshairs.import_text(_data(), plain)
    assert r3["added"] == 3, r3
    print("test_export_import_round_trip: OK")


def test_old_vault_without_crosshairs_loads():
    password = "test-password-123"
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "vault.enc")
        old = vault._empty_vault_v2()
        del old["crosshairs"]
        old["accounts"] = [{"id": "acc-1", "nickname": "Main"}]
        salt = os.urandom(vault._SALT_LEN)
        key = vault._derive_key(password, salt)
        with open(path, "wb") as fh:
            fh.write(salt + vault.Fernet(key).encrypt(json.dumps(old).encode()))
        loaded = vault.load_vault(password, path)
        assert loaded["crosshairs"] == []
        assert "crosshair_id" not in loaded["accounts"][0]  # untouched until linked
    print("test_old_vault_without_crosshairs_loads: OK")


if __name__ == "__main__":
    test_code_is_stored_exactly_as_pasted()
    test_validation()
    test_duplicates_and_tags()
    test_delete_clears_account_links()
    test_export_import_round_trip()
    test_old_vault_without_crosshairs_loads()
