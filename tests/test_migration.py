"""Plain assert-based check for the v1 -> v2 vault schema migration.

No test framework, no fixtures — run directly:
    python tests/test_migration.py
"""
import glob
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import vault  # noqa: E402


def _write_legacy_v1_vault(password: str, path: str, accounts: list) -> None:
    """Simulate an on-disk vault created by the pre-migration app (no schema_version)."""
    salt = os.urandom(vault._SALT_LEN)
    key = vault._derive_key(password, salt)
    token = vault.Fernet(key).encrypt(json.dumps({"accounts": accounts}).encode())
    with open(path, "wb") as fh:
        fh.write(salt + token)


def test_migration_adds_all_v2_fields_and_preserves_credentials():
    password = "test-password-123"
    accounts = [
        {"id": "acc-1", "nickname": "Main", "username": "user1", "email": "",
         "email_password": "", "email_url": "", "rank": "Diamond 2",
         "password": "hunter2", "notes": ""},
        {"id": "acc-2", "nickname": "Smurf", "username": "user2", "email": "",
         "email_password": "", "email_url": "", "rank": "",
         "password": "hunter3", "notes": "test note"},
    ]
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "vault.enc")
        _write_legacy_v1_vault(password, path, accounts)

        migrated = vault.load_vault(password, path)

        assert migrated["schema_version"] == vault.CURRENT_SCHEMA_VERSION
        assert migrated["categories"] == []
        assert migrated["tags"] == []
        assert migrated["saved_views"] == []
        assert migrated["category_orders"]["__all__"] == ["acc-1", "acc-2"]
        assert migrated["category_orders"]["__uncategorized__"] == ["acc-1", "acc-2"]
        assert migrated["preferences"] == {"default_startup_view_id": None}

        for i, acc in enumerate(migrated["accounts"]):
            assert acc["category_id"] is None
            assert acc["tag_ids"] == []
            assert acc["is_favorite"] is False
            assert acc["is_archived"] is False
            assert acc["launch_count"] == 0
            assert acc["created_at"] is None
            assert acc["updated_at"] is None
            assert acc["last_used_at"] is None
            assert acc["manual_order"] == i

        # Credentials must be preserved exactly, untouched by migration.
        assert migrated["accounts"][0]["username"] == "user1"
        assert migrated["accounts"][0]["password"] == "hunter2"
        assert migrated["accounts"][0]["rank"] == "Diamond 2"
        assert migrated["accounts"][1]["notes"] == "test note"

        # Backup of the original encrypted file must exist.
        backups = glob.glob(path + ".bak-*")
        assert len(backups) == 1, f"expected exactly one backup, found {backups}"

        # Loading again must NOT re-migrate or create a second backup —
        # the file on disk is now schema v2.
        reloaded = vault.load_vault(password, path)
        assert reloaded["schema_version"] == vault.CURRENT_SCHEMA_VERSION
        backups_after = glob.glob(path + ".bak-*")
        assert len(backups_after) == 1, "second load must not create another backup"

    print("test_migration_adds_all_v2_fields_and_preserves_credentials: OK")


def test_migrate_function_is_idempotent_on_already_v2_data():
    v2_data = vault._empty_vault_v2()
    v2_data["accounts"] = [{"id": "acc-1", "category_id": "cat-1"}]
    v2_data["category_orders"] = {"__all__": ["acc-1"], "cat-1": ["acc-1"]}

    once = vault._migrate_v1_to_v2(v2_data)
    twice = vault._migrate_v1_to_v2(once)

    assert once == v2_data, "migrating already-v2 data must be a no-op"
    assert twice == v2_data, "migrating twice must not change already-v2 data further"

    print("test_migrate_function_is_idempotent_on_already_v2_data: OK")


def test_create_vault_returns_data_matching_what_is_on_disk():
    """Regression test: create_vault()'s return value is what callers (api.py) use
    as their in-memory state. If it ever drifts from the v2 shape written to disk,
    the first _flush() re-saves a stale/incomplete dict, and the NEXT app launch
    sees no schema_version on disk and wrongly re-migrates, discarding category_orders."""
    password = "test-password-123"
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "vault.enc")
        returned = vault.create_vault(password, path)
        on_disk = vault.load_vault(password, path)

        assert returned == on_disk
        assert returned["schema_version"] == vault.CURRENT_SCHEMA_VERSION
        assert "category_orders" in returned

        # A second load must not detect a v1 vault and spuriously re-migrate.
        backups = glob.glob(path + ".bak-*")
        assert len(backups) == 0, "freshly created v2 vault must never trigger migration"

    print("test_create_vault_returns_data_matching_what_is_on_disk: OK")


def test_newer_schema_version_is_rejected():
    password = "test-password-123"
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "vault.enc")
        salt = os.urandom(vault._SALT_LEN)
        key = vault._derive_key(password, salt)
        future_data = vault._empty_vault_v2()
        future_data["schema_version"] = vault.CURRENT_SCHEMA_VERSION + 1
        token = vault.Fernet(key).encrypt(json.dumps(future_data).encode())
        with open(path, "wb") as fh:
            fh.write(salt + token)

        try:
            vault.load_vault(password, path)
            raise AssertionError("expected UnsupportedVersionError")
        except vault.UnsupportedVersionError:
            pass

    print("test_newer_schema_version_is_rejected: OK")


if __name__ == "__main__":
    test_migration_adds_all_v2_fields_and_preserves_credentials()
    test_migrate_function_is_idempotent_on_already_v2_data()
    test_create_vault_returns_data_matching_what_is_on_disk()
    test_newer_schema_version_is_rejected()
    print("All migration tests passed.")
