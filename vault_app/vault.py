"""
Encrypted vault — PBKDF2-HMAC-SHA256 key derivation + Fernet (AES-128-CBC + HMAC-SHA256).

File format on disk:
  [0:32]   random salt (32 bytes)
  [32:]    Fernet-encrypted JSON payload

The master password is NEVER stored; only the derived Fernet key is held in
memory while the vault is unlocked.
"""

from __future__ import annotations

import base64
import json
import os
import secrets

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

# 600 000 iterations — OWASP minimum for PBKDF2-HMAC-SHA256 as of 2023.
_PBKDF2_ITERATIONS = 600_000
# When the "password" is already a cryptographically random 256-bit key there
# is nothing to slow down, so a single iteration is fine.
_AUTO_KEY_ITERATIONS = 1
_SALT_LEN = 32


class VaultError(Exception):
    pass


class InvalidPasswordError(VaultError):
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


# ─── Public API ────────────────────────────────────────────────────────────────

def vault_exists(vault_path: str) -> bool:
    return os.path.isfile(vault_path)


def create_vault(password: str, vault_path: str, iterations: int = _PBKDF2_ITERATIONS) -> None:
    """Create a new, empty encrypted vault at *vault_path*."""
    salt = secrets.token_bytes(_SALT_LEN)
    key = _derive_key(password, salt, iterations)
    token = Fernet(key).encrypt(json.dumps({"accounts": []}).encode())
    with open(vault_path, "wb") as fh:
        fh.write(salt + token)


def load_vault_with_iterations(password: str, vault_path: str, iterations: int) -> dict:
    """Decrypt vault using a specific iteration count (used for auto-key vaults)."""
    with open(vault_path, "rb") as fh:
        raw = fh.read()
    salt, token = raw[:_SALT_LEN], raw[_SALT_LEN:]
    key = _derive_key(password, salt, iterations)
    try:
        plaintext = Fernet(key).decrypt(token)
    except InvalidToken:
        raise InvalidPasswordError("Incorrect master password.")
    return json.loads(plaintext)


def save_vault_with_iterations(password: str, vault_path: str, data: dict, iterations: int) -> None:
    """Re-encrypt using a specific iteration count (used for auto-key vaults)."""
    with open(vault_path, "rb") as fh:
        salt = fh.read(_SALT_LEN)
    key = _derive_key(password, salt, iterations)
    token = Fernet(key).encrypt(json.dumps(data).encode())
    with open(vault_path, "wb") as fh:
        fh.write(salt + token)


def load_vault(password: str, vault_path: str) -> dict:
    """Decrypt and return vault dict.  Raises InvalidPasswordError on bad password."""
    with open(vault_path, "rb") as fh:
        raw = fh.read()
    salt, token = raw[:_SALT_LEN], raw[_SALT_LEN:]
    key = _derive_key(password, salt)
    try:
        plaintext = Fernet(key).decrypt(token)
    except InvalidToken:
        raise InvalidPasswordError("Incorrect master password.")
    return json.loads(plaintext)


def save_vault(password: str, vault_path: str, data: dict) -> None:
    """Re-encrypt *data* and write it to *vault_path*, reusing the existing salt."""
    with open(vault_path, "rb") as fh:
        salt = fh.read(_SALT_LEN)
    key = _derive_key(password, salt)
    token = Fernet(key).encrypt(json.dumps(data).encode())
    with open(vault_path, "wb") as fh:
        fh.write(salt + token)


def change_password(old_password: str, new_password: str, vault_path: str) -> None:
    """Re-derive key from *new_password* with a fresh salt and re-encrypt."""
    data = load_vault(old_password, vault_path)
    new_salt = secrets.token_bytes(_SALT_LEN)
    new_key = _derive_key(new_password, new_salt)
    token = Fernet(new_key).encrypt(json.dumps(data).encode())
    with open(vault_path, "wb") as fh:
        fh.write(new_salt + token)
