"""
pywebview JS ↔ Python bridge.

All public methods are callable from JavaScript as:
    await window.pywebview.api.method_name(args)

Return values must be JSON-serialisable.
"""

from __future__ import annotations

import json
import logging
import secrets
import threading
import uuid
from pathlib import Path
from typing import Any

from vault_app import config, crosshairs, launcher, organization, updater, vault
from vault_app.version import __version__

_log_dir = Path.home() / '.valorant_vault'
_log_dir.mkdir(parents=True, exist_ok=True)
logging.basicConfig(
    filename=str(_log_dir / 'debug.log'),
    level=logging.DEBUG,
    format='%(asctime)s %(threadName)s %(message)s',
)
_log = logging.getLogger(__name__)


class VaultAPI:
    def __init__(self) -> None:
        self._window = None          # set by main.py after window creation
        self._updater = updater.Updater()
        self._password: str | None = None
        self._data: dict | None = None
        self._cfg: dict = config.load_config()
        self._auto_key_iterations: int = vault._AUTO_KEY_ITERATIONS

    # ─── Vault info ───────────────────────────────────────────────────────────

    def get_vault_info(self) -> dict:
        """Return vault existence and protection mode — called on startup."""
        return _ok(
            exists=vault.vault_exists(config.VAULT_FILE),
            protected=bool(self._cfg.get("protected", True)),
        )

    # ─── Vault lifecycle ──────────────────────────────────────────────────────

    def vault_exists(self) -> bool:
        return vault.vault_exists(config.VAULT_FILE)

    def create_vault_protected(self, password: str) -> dict:
        if len(password) < 6:
            return _err("Password must be at least 6 characters.")
        try:
            _log.debug('create_vault_protected: creating vault at %s', config.VAULT_FILE)
            self._data = vault.create_vault(password, config.VAULT_FILE)
            _log.debug('create_vault_protected: vault created OK')
            self._password = password
            self._cfg["protected"] = True
            self._cfg["auto_key"] = ""
            config.save_config(self._cfg)
            return _ok()
        except Exception as exc:
            _log.error('create_vault_protected FAILED: %s', exc, exc_info=True)
            return _err(str(exc))

    def create_vault_unprotected(self) -> dict:
        try:
            auto_key = secrets.token_hex(32)
            self._data = vault.create_vault(auto_key, config.VAULT_FILE, iterations=vault._AUTO_KEY_ITERATIONS)
            self._password = auto_key
            self._auto_key_iterations = vault._AUTO_KEY_ITERATIONS
            self._cfg["protected"] = False
            self._cfg["auto_key"] = auto_key
            config.save_config(self._cfg)
            return _ok()
        except Exception as exc:
            return _err(str(exc))

    def auto_unlock(self) -> dict:
        auto_key = self._cfg.get("auto_key", "")
        if not auto_key:
            return _err("No auto-key found. Vault may be corrupted.")
        try:
            try:
                data = vault.load_vault_with_iterations(
                    auto_key, config.VAULT_FILE, vault._AUTO_KEY_ITERATIONS
                )
                iterations = vault._AUTO_KEY_ITERATIONS
            except vault.InvalidPasswordError:
                data = vault.load_vault(auto_key, config.VAULT_FILE)
                iterations = vault._PBKDF2_ITERATIONS
            self._data = data
            self._password = auto_key
            self._auto_key_iterations = iterations
            return _ok()
        except vault.InvalidPasswordError:
            return _err("Auto-unlock failed. Vault may be corrupted.")
        except Exception as exc:
            return _err(str(exc))

    def unlock_vault(self, password: str) -> dict:
        try:
            self._data = vault.load_vault(password, config.VAULT_FILE)
            self._password = password
            return _ok()
        except vault.InvalidPasswordError:
            return _err("Incorrect master password.")
        except Exception as exc:
            return _err(str(exc))

    def lock_vault(self) -> dict:
        self._password = None
        self._data = None
        return _ok()

    def change_password(self, old_password: str, new_password: str) -> dict:
        if len(new_password) < 6:
            return _err("New password must be at least 6 characters.")
        try:
            vault.change_password(old_password, new_password, config.VAULT_FILE)
            self._password = new_password
            self._cfg["protected"] = True
            self._cfg["auto_key"] = ""
            config.save_config(self._cfg)
            return _ok()
        except vault.InvalidPasswordError:
            return _err("Current password is incorrect.")
        except Exception as exc:
            return _err(str(exc))

    def remove_password(self, current_password: str) -> dict:
        """Switch a password-protected vault to unprotected (auto-key) mode."""
        try:
            auto_key = secrets.token_hex(32)
            vault.change_password(current_password, auto_key, config.VAULT_FILE)
            self._password = auto_key
            self._auto_key_iterations = vault._PBKDF2_ITERATIONS  # change_password writes 600k
            self._cfg["protected"] = False
            self._cfg["auto_key"] = auto_key
            config.save_config(self._cfg)
            return _ok()
        except vault.InvalidPasswordError:
            return _err("Incorrect master password.")
        except Exception as exc:
            return _err(str(exc))

    def add_password(self, new_password: str) -> dict:
        """Switch an unprotected vault to password-protected mode."""
        if len(new_password) < 6:
            return _err("Password must be at least 6 characters.")
        if not self._password:
            return _err("Vault is not unlocked.")
        try:
            vault.change_password(self._password, new_password, config.VAULT_FILE,
                                  old_iterations=self._auto_key_iterations)
            self._password = new_password
            self._cfg["protected"] = True
            self._cfg["auto_key"] = ""
            config.save_config(self._cfg)
            return _ok()
        except Exception as exc:
            return _err(str(exc))

    # ─── Accounts CRUD ────────────────────────────────────────────────────────

    def get_accounts(self) -> list[dict]:
        # Never log self._data: it holds decrypted credentials.
        _log.debug('get_accounts called: vault loaded=%s', self._data is not None)
        if self._data is None:
            return []
        result = [_strip_password(a) for a in self._data.get("accounts", [])]
        _log.debug('get_accounts returning %d accounts', len(result))
        return result

    def open_url(self, url: str) -> dict:
        import webbrowser
        webbrowser.open(url)
        return _ok()

    def get_account_password(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        acc = next((a for a in self._data["accounts"] if a["id"] == id), None)
        if not acc:
            return _err("Account not found.")
        return _ok(password=acc.get("password", ""))

    def get_past_passwords(self) -> dict:
        """Distinct Riot passwords from every account (current and previous), newest first,
        for the account form's "use a past password" list. Only sent when the user opens it."""
        if not self._data:
            return _err("Vault is locked.")
        return _ok(passwords=organization.past_passwords(self._data.get("accounts", [])))

    def get_account_for_edit(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        acc = next((a for a in self._data["accounts"] if a["id"] == id), None)
        if not acc:
            return _err("Account not found.")
        return _ok(**{k: v for k, v in acc.items() if k != "password_history"})

    def add_account(
        self, nickname: str, username: str, password: str,
        notes: str = "", email: str = "", email_password: str = "", email_url: str = "", rank: str = "",
        category_id: str | None = None, tag_ids: list[str] | None = None,
        tracker_url: str = "", is_favorite: bool = False, is_archived: bool = False,
        purchased_from: str = "", purchase_price: str = "", purchase_date: str = "",
        restriction: dict | None = None,
    ) -> dict:
        _log.debug('add_account called: nickname=%r, self._data keys=%r', nickname, list(self._data.keys()) if self._data else None)
        if not self._data:
            return _err("Vault is locked.")
        account = self._new_account(
            nickname, username, password, notes, email, email_password, email_url, rank,
            category_id, tag_ids, tracker_url, is_favorite, is_archived,
            purchased_from, purchase_price, purchase_date, restriction,
        )
        self._data["accounts"].append(account)
        _log.debug('add_account after append: accounts count=%d', len(self._data["accounts"]))
        try:
            self._flush()
            _log.debug('add_account flush succeeded')
        except Exception as exc:
            _log.error('add_account flush FAILED: %s', exc, exc_info=True)
            return _err(f"Failed to save account: {exc}")
        _log.debug('add_account returning ok id=%s', account["id"])
        return _ok(id=account["id"])

    def _new_account(
        self, nickname: str = "", username: str = "", password: str = "",
        notes: str = "", email: str = "", email_password: str = "", email_url: str = "", rank: str = "",
        category_id: str | None = None, tag_ids: list[str] | None = None,
        tracker_url: str = "", is_favorite: bool = False, is_archived: bool = False,
        purchased_from: str = "", purchase_price: str = "", purchase_date: str = "",
        restriction: dict | None = None,
    ) -> dict:
        now = organization.now_iso()
        return {
            "id": str(uuid.uuid4()),
            "nickname": nickname.strip(),
            "username": username.strip(),
            "email": email.strip(),
            "email_password": email_password,
            "email_url": email_url.strip(),
            "rank": rank.strip(),
            "password": password,
            "notes": notes.strip(),
            "category_id": category_id,
            "tag_ids": list(tag_ids) if tag_ids else [],
            "tracker_url": tracker_url.strip(),
            "is_favorite": bool(is_favorite),
            "is_archived": bool(is_archived),
            "purchased_from": purchased_from.strip(),
            "purchase_price": purchase_price.strip(),
            "purchase_date": purchase_date.strip(),
            **organization.clean_restriction(restriction),
            "launch_count": 0,
            "created_at": now,
            "updated_at": now,
            "last_used_at": None,
            "manual_order": len(self._data["accounts"]),
        }

    def update_account(
        self,
        id: str,
        nickname: str,
        username: str,
        password: str,
        notes: str = "",
        email: str = "",
        email_password: str = "",
        email_url: str = "",
        rank: str = "",
        category_id: str | None = None,
        tag_ids: list[str] | None = None,
        tracker_url: str = "",
        is_favorite: bool = False,
        is_archived: bool = False,
        purchased_from: str = "",
        purchase_price: str = "",
        purchase_date: str = "",
        restriction: dict | None = None,
    ) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        for acc in self._data["accounts"]:
            if acc["id"] == id:
                acc["nickname"] = nickname.strip()
                acc["username"] = username.strip()
                acc["email"] = email.strip()
                acc["email_url"] = email_url.strip()
                acc["rank"] = rank.strip()
                if email_password:
                    acc["email_password"] = email_password
                if password:
                    organization.remember_old_password(acc, password)
                    acc["password"] = password
                acc["notes"] = notes.strip()
                acc["category_id"] = category_id
                if tag_ids is not None:
                    acc["tag_ids"] = list(tag_ids)
                acc["tracker_url"] = tracker_url.strip()
                acc["is_favorite"] = bool(is_favorite)
                acc["is_archived"] = bool(is_archived)
                acc["purchased_from"] = purchased_from.strip()
                acc["purchase_price"] = purchase_price.strip()
                acc["purchase_date"] = purchase_date.strip()
                acc.update(organization.clean_restriction(restriction))
                acc["updated_at"] = organization.now_iso()
                self._flush()
                return _ok()
        return _err("Account not found.")

    def export_account(self, id: str, options: dict | None = None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        acc = next((a for a in self._data["accounts"] if a["id"] == id), None)
        if not acc:
            return _err("Account not found.")
        return self._write_export([acc], f"{acc.get('nickname', 'account')}.txt", options)

    def export_accounts(self, options: dict | None = None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        accounts = self._data.get("accounts", [])
        if not accounts:
            return _err("No accounts to export.")
        return self._write_export(accounts, "vault_accounts.txt", options)

    def export_selected(self, ids: list[str], options: dict | None = None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        id_set = set(ids)
        accounts = [a for a in self._data.get("accounts", []) if a["id"] in id_set]
        if not accounts:
            return _err("No accounts to export.")
        return self._write_export(accounts, "selected_accounts.txt", options)

    def _write_export(self, accounts: list, default_filename: str, options: dict | None = None) -> dict:
        opts = options or {}
        content = organization.format_export_text(
            accounts,
            include_password=bool(opts.get("include_password")),
            include_email_password=bool(opts.get("include_email_password")),
        )
        try:
            import tempfile, subprocess, os
            tmp = tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8",
                suffix=".txt",
                prefix=default_filename.replace(".txt", "_"),
                delete=False,
            )
            tmp.write(content)
            tmp.close()
            subprocess.Popen(["notepad.exe", tmp.name])
            return _ok(path=tmp.name)
        except Exception as exc:
            return _err(str(exc))

    def delete_account(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        if not organization.remove_account_everywhere(self._data, id):
            return _err("Account not found.")
        self._flush()
        return _ok()

    # ─── Categories ───────────────────────────────────────────────────────────

    def get_categories(self) -> list[dict]:
        if not self._data:
            return []
        return list(self._data.get("categories", []))

    def add_category(self, name: str, description: str = "", color: str = "#FF4655", icon: str = "") -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            category = organization.add_category(self._data, name, description, color, icon)
            self._flush()
            return _ok(category=category)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("add_category FAILED: %s", exc, exc_info=True)
            return _err("Failed to add category.")

    def update_category(
        self, id: str, name: str | None = None, description: str | None = None,
        color: str | None = None, icon: str | None = None,
    ) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            category = organization.update_category(self._data, id, name, description, color, icon)
            self._flush()
            return _ok(category=category)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("update_category FAILED: %s", exc, exc_info=True)
            return _err("Failed to update category.")

    def delete_category(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.delete_category(self._data, id)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("delete_category FAILED: %s", exc, exc_info=True)
            return _err("Failed to delete category.")

    def reorder_categories(self, ordered_ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.reorder_categories(self._data, ordered_ids)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("reorder_categories FAILED: %s", exc, exc_info=True)
            return _err("Failed to reorder categories.")

    # ─── Tags ─────────────────────────────────────────────────────────────────

    def get_tags(self) -> list[dict]:
        if not self._data:
            return []
        return list(self._data.get("tags", []))

    def add_tag(self, name: str, color: str = "#5B6EE8") -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            tag = organization.add_tag(self._data, name, color)
            self._flush()
            return _ok(tag=tag)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("add_tag FAILED: %s", exc, exc_info=True)
            return _err("Failed to add tag.")

    def update_tag(self, id: str, name: str | None = None, color: str | None = None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            tag = organization.update_tag(self._data, id, name, color)
            self._flush()
            return _ok(tag=tag)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("update_tag FAILED: %s", exc, exc_info=True)
            return _err("Failed to update tag.")

    def delete_tag(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.delete_tag(self._data, id)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("delete_tag FAILED: %s", exc, exc_info=True)
            return _err("Failed to delete tag.")

    def merge_tags(self, from_id: str, to_id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.merge_tags(self._data, from_id, to_id)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("merge_tags FAILED: %s", exc, exc_info=True)
            return _err("Failed to merge tags.")

    # ─── Saved Views ────────────────────────────────────────────────────────────

    def get_saved_views(self) -> list[dict]:
        if not self._data:
            return []
        return list(self._data.get("saved_views", []))

    def add_saved_view(self, name: str, snapshot: dict, is_pinned: bool = False) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            view = organization.add_saved_view(self._data, name, snapshot, is_pinned)
            self._flush()
            return _ok(view=view)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("add_saved_view FAILED: %s", exc, exc_info=True)
            return _err("Failed to save view.")

    def update_saved_view(
        self, id: str, name: str | None = None, snapshot: dict | None = None,
        is_pinned: bool | None = None,
    ) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            view = organization.update_saved_view(self._data, id, name, snapshot, is_pinned)
            self._flush()
            return _ok(view=view)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("update_saved_view FAILED: %s", exc, exc_info=True)
            return _err("Failed to update saved view.")

    def delete_saved_view(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.delete_saved_view(self._data, id)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("delete_saved_view FAILED: %s", exc, exc_info=True)
            return _err("Failed to delete saved view.")

    # ─── Manual ordering ────────────────────────────────────────────────────────

    def get_category_orders(self) -> dict:
        if not self._data:
            return {}
        return dict(self._data.get("category_orders", {}))

    def set_account_order(self, scope_key: str, ordered_ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            organization.set_account_order(self._data, scope_key, ordered_ids)
            self._flush()
            return _ok()
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("set_account_order FAILED: %s", exc, exc_info=True)
            return _err("Failed to save order.")

    # ─── Bulk account operations ────────────────────────────────────────────────

    def bulk_set_favorite(self, ids: list[str], is_favorite: bool) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_set_favorite(self._data, ids, is_favorite)
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("bulk_set_favorite FAILED: %s", exc, exc_info=True)
            return _err("Failed to update favorites.")

    def bulk_set_archived(self, ids: list[str], is_archived: bool) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_set_archived(self._data, ids, is_archived)
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("bulk_set_archived FAILED: %s", exc, exc_info=True)
            return _err("Failed to update archive status.")

    def bulk_move_to_category(self, ids: list[str], category_id: str | None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_move_to_category(self._data, ids, category_id)
            self._flush()
            return _ok(count=count)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("bulk_move_to_category FAILED: %s", exc, exc_info=True)
            return _err("Failed to move accounts.")

    def bulk_add_tags(self, ids: list[str], tag_ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_add_tags(self._data, ids, tag_ids)
            self._flush()
            return _ok(count=count)
        except organization.OrgError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("bulk_add_tags FAILED: %s", exc, exc_info=True)
            return _err("Failed to add tags.")

    def bulk_remove_tags(self, ids: list[str], tag_ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_remove_tags(self._data, ids, tag_ids)
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("bulk_remove_tags FAILED: %s", exc, exc_info=True)
            return _err("Failed to remove tags.")

    def bulk_delete_accounts(self, ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = organization.bulk_delete_accounts(self._data, ids)
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("bulk_delete_accounts FAILED: %s", exc, exc_info=True)
            return _err("Failed to delete accounts.")

    # ─── Crosshair Vault ──────────────────────────────────────────────────────
    # Local storage + clipboard only: the game is never touched. Codes are
    # applied in-game via Settings > Crosshair > Import Profile Code.

    def list_crosshairs(self) -> list[dict]:
        if not self._data:
            return []
        crosshairs.ensure_schema(self._data)
        return [dict(x) for x in self._data["crosshairs"]]

    def check_crosshair_code(self, code: str, exclude_id: str | None = None) -> dict:
        """Validation + duplicate lookup for the editor, without saving."""
        if not self._data:
            return _err("Vault is locked.")
        normalized = crosshairs.normalize_code(code)
        try:
            warning = crosshairs.check_code(normalized)
        except crosshairs.CrosshairError as exc:
            return _ok(valid=False, error=str(exc), warning=None, duplicate=None)
        dup = crosshairs.find_duplicate(self._data, normalized, exclude_id)
        return _ok(valid=True, warning=warning,
                   duplicate={"id": dup["id"], "name": dup["name"]} if dup else None)

    def save_crosshair(self, payload: dict) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            xh = crosshairs.save_crosshair(self._data, payload or {})
            self._flush()
            return _ok(crosshair=dict(xh))
        except crosshairs.CrosshairError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("save_crosshair FAILED: %s", exc, exc_info=True)
            return _err("Failed to save crosshair.")

    def delete_crosshairs(self, ids: list[str]) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = crosshairs.delete_crosshairs(self._data, ids or [])
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("delete_crosshairs FAILED: %s", exc, exc_info=True)
            return _err("Failed to delete crosshairs.")

    def set_crosshair_favorite(self, ids: list[str], favorite: bool) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = crosshairs.set_favorite(self._data, ids or [], favorite)
            self._flush()
            return _ok(count=count)
        except Exception as exc:
            _log.error("set_crosshair_favorite FAILED: %s", exc, exc_info=True)
            return _err("Failed to update favorites.")

    def add_crosshair_tag(self, ids: list[str], tag: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            count = crosshairs.add_tag(self._data, ids or [], tag)
            self._flush()
            return _ok(count=count)
        except crosshairs.CrosshairError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("add_crosshair_tag FAILED: %s", exc, exc_info=True)
            return _err("Failed to add tag.")

    def mark_crosshair_copied(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            xh = crosshairs.mark_copied(self._data, id)
            self._flush()
            return _ok(copies=xh["copies"])
        except crosshairs.CrosshairError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("mark_crosshair_copied FAILED: %s", exc, exc_info=True)
            return _err("Failed to record copy.")

    def set_account_crosshair(self, account_id: str, crosshair_id: str | None) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        try:
            crosshairs.set_account_crosshair(self._data, account_id, crosshair_id or None)
            self._flush()
            return _ok()
        except crosshairs.CrosshairError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("set_account_crosshair FAILED: %s", exc, exc_info=True)
            return _err("Failed to link crosshair.")

    def import_accounts_file(self) -> dict:
        """Pick an export .txt (or username:password list) and add the accounts in it.
        Usernames already in the vault are skipped."""
        if not self._data:
            return _err("Vault is locked.")
        if not self._window:
            return _err("File dialog unavailable.")
        try:
            import webview
            kind = webview.FileDialog.OPEN if hasattr(webview, "FileDialog") else webview.OPEN_DIALOG
            picked = self._window.create_file_dialog(
                kind, allow_multiple=False,
                file_types=("Account files (*.txt)", "All files (*.*)"),
            )
            if not picked:
                return _ok(cancelled=True)
            path = picked[0] if isinstance(picked, (list, tuple)) else picked
            with open(path, "r", encoding="utf-8-sig") as fh:
                text = fh.read()
        except Exception as exc:
            _log.error("import_accounts_file: could not read file: %s", type(exc).__name__)
            return _err(f"Could not read file: {exc}")
        return self.import_accounts_text(text)

    def import_accounts_text(self, text: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        parsed = organization.parse_import_text(text)
        if not parsed:
            return _err("No accounts found. Use a file exported from this app, or one username:password per line.")
        seen = {a.get("username", "").strip().lower() for a in self._data["accounts"]}
        added = skipped = no_password = 0
        for item in parsed:
            key = item["username"].strip().lower()
            if key in seen:
                skipped += 1
                continue
            seen.add(key)
            self._data["accounts"].append(self._new_account(**item))
            added += 1
            no_password += not item.get("password")
        if added:
            try:
                self._flush()
            except Exception as exc:
                _log.error("import_accounts flush FAILED: %s", type(exc).__name__)
                return _err(f"Failed to save imported accounts: {exc}")
        return _ok(added=added, skipped=skipped, no_password=no_password)

    def import_crosshairs(self, text: str) -> dict:
        """Import from pasted text: our export JSON, a JSON list, or one code per line."""
        if not self._data:
            return _err("Vault is locked.")
        try:
            result = crosshairs.import_text(self._data, text)
            if result["added"]:
                self._flush()
            return _ok(**result)
        except crosshairs.CrosshairError as exc:
            return _err(str(exc))
        except Exception as exc:
            _log.error("import_crosshairs FAILED: %s", exc, exc_info=True)
            return _err("Failed to import crosshairs.")

    def import_crosshairs_file(self) -> dict:
        """Pick a .json/.txt file with the native dialog and import it."""
        if not self._data:
            return _err("Vault is locked.")
        if not self._window:
            return _err("File dialog unavailable.")
        try:
            import webview
            kind = webview.FileDialog.OPEN if hasattr(webview, "FileDialog") else webview.OPEN_DIALOG
            picked = self._window.create_file_dialog(
                kind, allow_multiple=False,
                file_types=("Crosshair files (*.json;*.txt)", "All files (*.*)"),
            )
            if not picked:
                return _ok(cancelled=True)
            path = picked[0] if isinstance(picked, (list, tuple)) else picked
            with open(path, "r", encoding="utf-8-sig") as fh:
                text = fh.read()
        except Exception as exc:
            _log.error("import_crosshairs_file FAILED: %s", exc, exc_info=True)
            return _err(f"Could not read file: {exc}")
        return self.import_crosshairs(text)

    def export_crosshairs(self, ids: list[str] | None = None) -> dict:
        """Save crosshairs (all, or *ids*) to a JSON file chosen by the user."""
        if not self._data:
            return _err("Vault is locked.")
        payload = crosshairs.export_payload(self._data, ids)
        if not payload["crosshairs"]:
            return _err("No crosshairs to export.")
        if not self._window:
            return _err("File dialog unavailable.")
        try:
            import webview
            kind = webview.FileDialog.SAVE if hasattr(webview, "FileDialog") else webview.SAVE_DIALOG
            picked = self._window.create_file_dialog(
                kind, save_filename="crosshairs.json",
                file_types=("JSON files (*.json)",),
            )
            if not picked:
                return _ok(cancelled=True)
            path = picked[0] if isinstance(picked, (list, tuple)) else picked
            if not str(path).lower().endswith(".json"):
                path = f"{path}.json"
            vault._atomic_write(str(path), json.dumps(payload, indent=2).encode("utf-8"))
            return _ok(path=str(path), count=len(payload["crosshairs"]))
        except Exception as exc:
            _log.error("export_crosshairs FAILED: %s", exc, exc_info=True)
            return _err(f"Export failed: {exc}")

    # ─── Launcher ─────────────────────────────────────────────────────────────

    def launch_account(self, id: str) -> dict:
        if not self._data:
            return _err("Vault is locked.")
        acc = next((a for a in self._data["accounts"] if a["id"] == id), None)
        if acc is None:
            return _err("Account not found.")

        def _status(msg: str) -> None:
            if self._window:
                safe = json.dumps(msg)
                self._window.evaluate_js(f"window.__onLaunchStatus({safe})")
            if msg.startswith("Credentials submitted"):
                organization.record_successful_launch(acc)
                try:
                    self._flush()
                except Exception as exc:
                    _log.error("Failed to persist launch tracking: %s", exc, exc_info=True)
                if self._window:
                    def _close():
                        import time
                        time.sleep(2)
                        self._window.destroy()
                    threading.Thread(target=_close, daemon=True).start()

        threading.Thread(
            target=self._launch_elevated,
            args=(acc["username"], acc["password"], _status),
            daemon=True,
        ).start()
        return _ok()

    def _launch_elevated(self, username: str, password: str, status_cb) -> None:
        import tempfile, subprocess, time, sys, ctypes, os

        exe = sys.executable
        # Write credentials to a temp file
        creds = {"riot_path": self._cfg.get("riot_client_path", ""),
                 "username": username, "password": password}
        tmp = tempfile.NamedTemporaryFile(mode="w", suffix=".json",
                                          delete=False, encoding="utf-8")
        json.dump(creds, tmp)
        tmp.close()
        creds_path = tmp.name
        status_path = creds_path + ".status"

        status_cb("Waiting for elevation approval…")

        # Launch our own exe in headless mode, elevated via runas (one UAC prompt)
        ret = ctypes.windll.shell32.ShellExecuteW(
            None, "runas", exe, f'--headless-launch "{creds_path}"', None, 0)
        if ret <= 32:
            status_cb("⚠ Elevation was cancelled or failed.")
            try: os.remove(creds_path)
            except: pass
            return

        status_cb("Launching Riot Client…")
        last = ""
        for _ in range(90):
            time.sleep(1)
            try:
                with open(status_path, "r", encoding="utf-8") as f:
                    msg = f.read().strip()
                if msg and msg != last:
                    last = msg
                    status_cb(msg)
                if msg.startswith("Credentials submitted") or msg.startswith("⚠"):
                    break
            except FileNotFoundError:
                pass

        for p in (creds_path, status_path):
            try: os.remove(p)
            except: pass

    # ─── Settings ─────────────────────────────────────────────────────────────

    def get_config(self) -> dict:
        # Never expose auto_key to the frontend
        return {k: v for k, v in self._cfg.items() if k != "auto_key"}

    def save_config(self, riot_client_path: str) -> dict:
        self._cfg["riot_client_path"] = riot_client_path.strip()
        config.save_config(self._cfg)
        return _ok()

    _UI_PREF_KEYS = {"sidebar_collapsed", "view_mode", "card_density", "last_sort_mode", "last_sidebar_scope"}

    def save_ui_prefs(self, prefs: dict) -> dict:
        for key, value in prefs.items():
            if key in self._UI_PREF_KEYS:
                self._cfg[key] = value
        config.save_config(self._cfg)
        return _ok()

    # ─── Internal ─────────────────────────────────────────────────────────────

    # ── Updates ────────────────────────────────────────────────────────────
    def get_app_version(self) -> dict:
        return _ok(version=__version__)

    def get_whats_new(self) -> dict:
        """Release notes saved before an in-app update, returned once on the first start of that version."""
        wn = self._cfg.pop("whats_new", None)
        if not wn:
            return _ok(show=False)
        config.save_config(self._cfg)
        if wn.get("version") != __version__:   # install failed or was rolled back
            return _ok(show=False)
        return _ok(show=True, version=__version__, notes=wn.get("notes", ""))

    def check_for_update(self) -> dict:
        try:
            return _ok(**self._updater.check())
        except Exception as exc:
            _log.warning("Update check failed: %s", exc)
            return _err("Could not check for updates. Check your internet connection.")

    def start_update_download(self) -> dict:
        if not self._updater.start_download():
            return _err("No update available to download.")
        return _ok()

    def get_update_status(self) -> dict:
        return _ok(**self._updater.status())

    def install_update(self) -> dict:
        rel = self._updater.pending_release()
        if rel:  # shown once by get_whats_new() after the new version starts
            self._cfg["whats_new"] = {"version": rel["version"], "notes": rel.get("notes", "")}
            config.save_config(self._cfg)
        try:
            self._updater.install()
        except Exception as exc:
            _log.error("Failed to start installer: %s", exc, exc_info=True)
            return _err(str(exc))
        if self._window:
            def _close():
                import time
                time.sleep(1)
                self._window.destroy()
            threading.Thread(target=_close, daemon=True).start()
        return _ok()

    def _flush(self) -> None:
        if self._password and self._data is not None:
            if self._cfg.get("protected", True):
                vault.save_vault(self._password, config.VAULT_FILE, self._data)
            else:
                vault.save_vault_with_iterations(
                    self._password, config.VAULT_FILE, self._data, self._auto_key_iterations
                )

    def _js_callback(self, fn: str, payload: dict) -> None:
        if self._window:
            self._window.evaluate_js(f"window.{fn}({json.dumps(payload)})")


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _ok(**kwargs) -> dict:
    return {"success": True, **kwargs}


def _err(message: str) -> dict:
    return {"success": False, "error": message}


def _strip_password(acc: dict) -> dict:
    return {k: v for k, v in acc.items() if k not in ("password", "password_history")}
