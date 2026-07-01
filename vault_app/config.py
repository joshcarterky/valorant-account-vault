"""
Persistent settings stored in %USERPROFILE%\\.valorant_vault\\config.json.
The encrypted vault lives in the same directory.
"""

from __future__ import annotations

import json
from pathlib import Path

_APP_DIR = Path.home() / ".valorant_vault"

VAULT_FILE = str(_APP_DIR / "vault.enc")
CONFIG_FILE = str(_APP_DIR / "config.json")

_DEFAULTS: dict = {
    "riot_client_path": r"C:\Riot Games\Riot Client\RiotClientServices.exe",
    # True  → vault requires a master password on every unlock
    # False → vault is auto-unlocked with a stored machine key (no prompt)
    "protected": True,
    # Randomly generated key used when protected=False.  Not a password —
    # it just keeps the vault file from being plain JSON on disk.
    "auto_key": "",
    # UI mechanics only — nameless, non-sensitive, safe in plaintext.
    "sidebar_collapsed": False,
    "view_mode": "grid",
    "card_density": "comfortable",
    "last_sort_mode": "custom",
    "last_sidebar_scope": "all",
}


def _ensure_dir() -> None:
    _APP_DIR.mkdir(parents=True, exist_ok=True)


def load_config() -> dict:
    _ensure_dir()
    cfg = _DEFAULTS.copy()
    if Path(CONFIG_FILE).exists():
        try:
            with open(CONFIG_FILE) as fh:
                cfg.update(json.load(fh))
        except Exception:
            pass
    return cfg


def save_config(data: dict) -> None:
    _ensure_dir()
    with open(CONFIG_FILE, "w") as fh:
        json.dump(data, fh, indent=2)
