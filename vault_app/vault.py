"""
Encrypted vault — PBKDF2-HMAC-SHA256 key derivation + Fernet (AES-128-CBC + HMAC-SHA256).

File format on disk:
  [0:32]   random salt (32 bytes)
  [32:]    Fernet-encrypted JSON payload

The master password is NEVER stored; only the derived Fernet key is held in
memory while the vault is unlocked.

Schema versions
----------------
v1 (legacy, implicit — no "schema_version" key): {"accounts": [...]}
v2: adds schema_version, categories, tags, saved_views, category_orders,
    preferences, and per-account organization fields (category_id, tag_ids,
    is_favorite, is_archived, launch_count, created_at, updated_at,
    last_used_at, manual_order). See _migrate_v1_to_v2 for the exact mapping.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import secrets
import shutil
import time

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

_log = logging.getLogger(__name__)

# 600 000 iterations — OWASP minimum for PBKDF2-HMAC-SHA256 as of 2023.
_PBKDF2_ITERATIONS = 600_000
# When the "password" is already a cryptographically random 256-bit key there
# is nothing to slow down, so a single iteration is fine.
_AUTO_KEY_ITERATIONS = 1
_SALT_LEN = 32

CURRENT_SCHEMA_VERSION = 2


class VaultError(Exception):
    pass


class InvalidPasswordError(VaultError):
    pass


class UnsupportedVersionError(VaultError):
    """Raised when a vault's schema_version is newer than this app understands."""
    pass


# ─── Key derivation ────────────────────────────────────────────────────────────

def _derive_key(password: str, salt: bytes, iterations: int = _PBKDF2_ITERATIONS) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=iterations,
        backend=default_backend(),
    )
    return base64.urlsafe_b64encode(kdf.derive(password.encode()))


# ─── Atomic disk I/O ────────────────────────────────────────────────────────────

def _atomic_write(path: str, blob: bytes) -> None:
    """Write *blob* to *path* without ever leaving a half-written file behind.

    Writes to a temp file, fsyncs it, then uses os.replace() — atomic on
    Windows (MoveFileEx under the hood) as well as POSIX.
    """
    tmp_path = path + ".tmp"
    with open(tmp_path, "wb") as fh:
        fh.write(blob)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp_path, path)


def _backup_if_needed(vault_path: str) -> None:
    """Copy the still-encrypted vault file aside before a schema migration.

    Guarded by an existence check so re-entering this path (e.g. the process
    was killed between backup and re-save on a previous attempt) never
    clobbers an existing backup.
    """
    backup_path = f"{vault_path}.bak-{time.strftime('%Y%m%d-%H%M%S')}"
    if not os.path.exists(backup_path):
        shutil.copy2(vault_path, backup_path)
        _log.info("Vault backed up to %s before migration", backup_path)


# ─── Schema migration ───────────────────────────────────────────────────────────

def _empty_vault_v2() -> dict:
    return {
        "schema_version": CURRENT_SCHEMA_VERSION,
        "accounts": [],
        "categories": [],
        "tags": [],
        "saved_views": [],
        "category_orders": {"__all__": [], "__uncategorized__": []},
        "preferences": {"default_startup_view_id": None},
        # Crosshair Vault (additive — no schema bump; older vaults get [] on load)
        "crosshairs": [],
    }


def _migrate_v1_to_v2(data: dict) -> dict:
    """Pure, in-memory migration. Never touches disk — caller handles backup/save."""
    if data.get("schema_version") == CURRENT_SCHEMA_VERSION:
        return data  # already migrated — no-op, keeps this safe to call defensively

    accounts = data.get("accounts", [])
    migrated_accounts = []
    all_order = []
    for i, acc in enumerate(accounts):
        migrated = dict(acc)
        migrated.setdefault("category_id", None)
        migrated.setdefault("tag_ids", [])
        migrated.setdefault("is_favorite", False)
        migrated.setdefault("is_archived", False)
        migrated.setdefault("launch_count", 0)
        # Unknown historically — don't fabricate a timestamp for pre-existing accounts.
        migrated.setdefault("created_at", None)
        migrated.setdefault("updated_at", None)
        migrated.setdefault("last_used_at", None)
        migrated.setdefault("manual_order", i)
        migrated_accounts.append(migrated)
        all_order.append(migrated["id"])

    return {
        "schema_version": CURRENT_SCHEMA_VERSION,
        "accounts": migrated_accounts,
        "categories": data.get("categories", []),
        "tags": data.get("tags", []),
        "saved_views": data.get("saved_views", []),
        # Everything starts uncategorized right after migration, so both
        # order lists are identical at this point.
        "category_orders": {"__all__": list(all_order), "__uncategorized__": list(all_order)},
        "preferences": data.get("preferences", {"default_startup_view_id": None}),
        "crosshairs": data.get("crosshairs", []),
    }


def _decrypt_and_migrate(token: bytes, key: bytes, password: str, vault_path: str, iterations: int) -> dict:
    try:
        plaintext = Fernet(key).decrypt(token)
    except InvalidToken:
        raise InvalidPasswordError("Incorrect master password.")
    data = json.loads(plaintext)
    version = data.get("schema_version", 1)

    if version > CURRENT_SCHEMA_VERSION:
        raise UnsupportedVersionError(
            f"This vault was created by a newer version of the app (schema v{version})."
        )

    if version < CURRENT_SCHEMA_VERSION:
        try:
            _backup_if_needed(vault_path)
            data = _migrate_v1_to_v2(data)
            _save(password, vault_path, data, iterations)
            _log.info("Vault migrated: schema v%d -> v%d", version, CURRENT_SCHEMA_VERSION)
        except Exception:
            _log.error("Vault migration v%d -> v%d FAILED", version, CURRENT_SCHEMA_VERSION, exc_info=True)
            raise

    # Crosshair Vault is an additive key, not a schema bump: vaults saved
    # before it existed simply get an empty list (persisted on next save).
    if not isinstance(data.get("crosshairs"), list):
        data["crosshairs"] = []

    return data


# ─── Public API ────────────────────────────────────────────────────────────────

def vault_exists(vault_path: str) -> bool:
    return os.path.isfile(vault_path)


def create_vault(password: str, vault_path: str, iterations: int = _PBKDF2_ITERATIONS) -> dict:
    """Create a new, empty encrypted vault (schema v2) at *vault_path*. Returns the initial data dict."""
    salt = secrets.token_bytes(_SALT_LEN)
    key = _derive_key(password, salt, iterations)
    data = _empty_vault_v2()
    token = Fernet(key).encrypt(json.dumps(data).encode())
    _atomic_write(vault_path, salt + token)
    return data


def load_vault_with_iterations(password: str, vault_path: str, iterations: int) -> dict:
    """Decrypt vault using a specific iteration count (used for auto-key vaults)."""
    with open(vault_path, "rb") as fh:
        raw = fh.read()
    salt, token = raw[:_SALT_LEN], raw[_SALT_LEN:]
    key = _derive_key(password, salt, iterations)
    return _decrypt_and_migrate(token, key, password, vault_path, iterations)


def save_vault_with_iterations(password: str, vault_path: str, data: dict, iterations: int) -> None:
    """Re-encrypt using a specific iteration count (used for auto-key vaults)."""
    _save(password, vault_path, data, iterations)


def load_vault(password: str, vault_path: str) -> dict:
    """Decrypt and return vault dict. Raises InvalidPasswordError on bad password."""
    with open(vault_path, "rb") as fh:
        raw = fh.read()
    salt, token = raw[:_SALT_LEN], raw[_SALT_LEN:]
    key = _derive_key(password, salt)
    return _decrypt_and_migrate(token, key, password, vault_path, _PBKDF2_ITERATIONS)


def save_vault(password: str, vault_path: str, data: dict) -> None:
    """Re-encrypt *data* and write it to *vault_path*, reusing the existing salt."""
    _save(password, vault_path, data, _PBKDF2_ITERATIONS)


def _save(password: str, vault_path: str, data: dict, iterations: int) -> None:
    with open(vault_path, "rb") as fh:
        salt = fh.read(_SALT_LEN)
    key = _derive_key(password, salt, iterations)
    token = Fernet(key).encrypt(json.dumps(data).encode())
    _atomic_write(vault_path, salt + token)


def change_password(old_password: str, new_password: str, vault_path: str,
                    old_iterations: int = _PBKDF2_ITERATIONS) -> None:
    """Re-derive key from *new_password* with a fresh salt and re-encrypt.
    Pass *old_iterations* when the current vault is an auto-key vault (1 iteration)."""
    data = load_vault_with_iterations(old_password, vault_path, old_iterations)
    new_salt = secrets.token_bytes(_SALT_LEN)
    new_key = _derive_key(new_password, new_salt)
    token = Fernet(new_key).encrypt(json.dumps(data).encode())
    _atomic_write(vault_path, new_salt + token)
