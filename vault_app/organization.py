"""
Pure functions over the decrypted vault dict for categories, tags, saved
views, manual ordering, and bulk account operations.

No file I/O, no encryption awareness. vault_app.api.py validates input at the
JS bridge boundary, calls these functions against self._data, then persists
the result via vault.save_vault()/save_vault_with_iterations(). Kept as
plain functions over dicts (not a class) so each one is trivially testable
with a dict literal.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Callable, Iterable

_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


class OrgError(Exception):
    """Validation failure: duplicate name, not found, bad color, etc."""
    pass


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ─── Validation ─────────────────────────────────────────────────────────────

def validate_color(color: str) -> str:
    color = (color or "").strip()
    if not _COLOR_RE.match(color):
        raise OrgError(f"'{color}' is not a valid color (expected #RRGGBB).")
    return color


def validate_unique_name(items: list[dict], name: str, exclude_id: str | None = None) -> str:
    name = (name or "").strip()
    if not name:
        raise OrgError("Name cannot be empty.")
    lowered = name.lower()
    for item in items:
        if item["id"] == exclude_id:
            continue
        if item["name"].strip().lower() == lowered:
            raise OrgError(f"'{name}' already exists.")
    return name


def _find(items: list[dict], item_id: str) -> dict:
    for item in items:
        if item["id"] == item_id:
            return item
    raise OrgError("Not found.")


# ─── Categories ─────────────────────────────────────────────────────────────

def add_category(data: dict, name: str, description: str = "", color: str = "#FF4655",
                  icon: str = "") -> dict:
    categories = data.setdefault("categories", [])
    name = validate_unique_name(categories, name)
    color = validate_color(color)
    category = {
        "id": str(uuid.uuid4()),
        "name": name,
        "description": (description or "").strip(),
        "color": color,
        "icon": (icon or "").strip(),
        "sort_order": len(categories),
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    categories.append(category)
    return category


def update_category(data: dict, category_id: str, name: str | None = None,
                     description: str | None = None, color: str | None = None,
                     icon: str | None = None) -> dict:
    categories = data.setdefault("categories", [])
    category = _find(categories, category_id)
    if name is not None:
        category["name"] = validate_unique_name(categories, name, exclude_id=category_id)
    if description is not None:
        category["description"] = description.strip()
    if color is not None:
        category["color"] = validate_color(color)
    if icon is not None:
        category["icon"] = icon.strip()
    category["updated_at"] = now_iso()
    return category


def delete_category(data: dict, category_id: str) -> None:
    """Delete a category. Never deletes accounts — members become uncategorized."""
    categories = data.setdefault("categories", [])
    _find(categories, category_id)
    data["categories"] = [c for c in categories if c["id"] != category_id]
    for acc in data.get("accounts", []):
        if acc.get("category_id") == category_id:
            acc["category_id"] = None
    data.setdefault("category_orders", {}).pop(category_id, None)


def reorder_categories(data: dict, ordered_ids: list[str]) -> None:
    categories = data.setdefault("categories", [])
    by_id = {c["id"]: c for c in categories}
    if set(by_id) != set(ordered_ids):
        raise OrgError("reorder_categories must include every existing category id exactly once.")
    for index, category_id in enumerate(ordered_ids):
        by_id[category_id]["sort_order"] = index
        by_id[category_id]["updated_at"] = now_iso()


# ─── Tags ───────────────────────────────────────────────────────────────────

def add_tag(data: dict, name: str, color: str = "#5B6EE8") -> dict:
    tags = data.setdefault("tags", [])
    name = validate_unique_name(tags, name)
    color = validate_color(color)
    tag = {"id": str(uuid.uuid4()), "name": name, "color": color}
    tags.append(tag)
    return tag


def update_tag(data: dict, tag_id: str, name: str | None = None,
               color: str | None = None) -> dict:
    tags = data.setdefault("tags", [])
    tag = _find(tags, tag_id)
    if name is not None:
        tag["name"] = validate_unique_name(tags, name, exclude_id=tag_id)
    if color is not None:
        tag["color"] = validate_color(color)
    return tag


def delete_tag(data: dict, tag_id: str) -> None:
    """Delete a tag. Never deletes accounts — it's just stripped from tag_ids."""
    tags = data.setdefault("tags", [])
    _find(tags, tag_id)
    data["tags"] = [t for t in tags if t["id"] != tag_id]
    for acc in data.get("accounts", []):
        if tag_id in acc.get("tag_ids", []):
            acc["tag_ids"] = [t for t in acc["tag_ids"] if t != tag_id]


def merge_tags(data: dict, from_id: str, to_id: str) -> None:
    """Reassign every account holding *from_id* to *to_id* (de-duped), then delete *from_id*."""
    tags = data.setdefault("tags", [])
    if from_id == to_id:
        raise OrgError("Cannot merge a tag into itself.")
    _find(tags, from_id)
    _find(tags, to_id)
    for acc in data.get("accounts", []):
        tag_ids = acc.get("tag_ids", [])
        if from_id not in tag_ids:
            continue
        seen = set()
        deduped = []
        for t in (to_id if t == from_id else t for t in tag_ids):
            if t not in seen:
                seen.add(t)
                deduped.append(t)
        acc["tag_ids"] = deduped
    data["tags"] = [t for t in tags if t["id"] != from_id]


# ─── Saved views ────────────────────────────────────────────────────────────

def add_saved_view(data: dict, name: str, snapshot: dict, is_pinned: bool = False) -> dict:
    views = data.setdefault("saved_views", [])
    name = validate_unique_name(views, name)
    view = {"id": str(uuid.uuid4()), "name": name, "is_pinned": bool(is_pinned),
             "snapshot": snapshot}
    views.append(view)
    return view


def update_saved_view(data: dict, view_id: str, name: str | None = None,
                       snapshot: dict | None = None, is_pinned: bool | None = None) -> dict:
    views = data.setdefault("saved_views", [])
    view = _find(views, view_id)
    if name is not None:
        view["name"] = validate_unique_name(views, name, exclude_id=view_id)
    if snapshot is not None:
        view["snapshot"] = snapshot
    if is_pinned is not None:
        view["is_pinned"] = bool(is_pinned)
    return view


def delete_saved_view(data: dict, view_id: str) -> None:
    views = data.setdefault("saved_views", [])
    _find(views, view_id)
    data["saved_views"] = [v for v in views if v["id"] != view_id]
    prefs = data.setdefault("preferences", {})
    if prefs.get("default_startup_view_id") == view_id:
        prefs["default_startup_view_id"] = None


# ─── Manual ordering ────────────────────────────────────────────────────────

def set_account_order(data: dict, scope_key: str, ordered_ids: list[str]) -> None:
    """scope_key is '__all__', '__uncategorized__', or a real category id."""
    if not scope_key:
        raise OrgError("scope_key cannot be empty.")
    valid_ids = {acc["id"] for acc in data.get("accounts", [])}
    filtered = [aid for aid in ordered_ids if aid in valid_ids]
    data.setdefault("category_orders", {})[scope_key] = filtered


def remove_account_everywhere(data: dict, account_id: str) -> bool:
    """Delete one account and sweep its id out of every manual-order list."""
    accounts = data.get("accounts", [])
    before = len(accounts)
    data["accounts"] = [a for a in accounts if a["id"] != account_id]
    removed = len(data["accounts"]) != before
    if removed:
        for order in data.get("category_orders", {}).values():
            if account_id in order:
                order[:] = [a for a in order if a != account_id]
    return removed


# ─── Launch tracking ────────────────────────────────────────────────────────

def record_successful_launch(account: dict) -> None:
    """Call only on a genuine 'Credentials submitted' success — never on a
    cancelled UAC prompt, missing Riot Client, or window-detection timeout."""
    account["launch_count"] = account.get("launch_count", 0) + 1
    account["last_used_at"] = now_iso()


# ─── Bulk account operations ────────────────────────────────────────────────

def _for_each_selected(data: dict, ids: Iterable[str], fn: Callable[[dict], None]) -> int:
    id_set = set(ids)
    count = 0
    for acc in data.get("accounts", []):
        if acc["id"] in id_set:
            fn(acc)
            acc["updated_at"] = now_iso()
            count += 1
    return count


def bulk_set_favorite(data: dict, ids: Iterable[str], is_favorite: bool) -> int:
    return _for_each_selected(data, ids, lambda acc: acc.__setitem__("is_favorite", bool(is_favorite)))


def bulk_set_archived(data: dict, ids: Iterable[str], is_archived: bool) -> int:
    return _for_each_selected(data, ids, lambda acc: acc.__setitem__("is_archived", bool(is_archived)))


def bulk_move_to_category(data: dict, ids: Iterable[str], category_id: str | None) -> int:
    if category_id is not None:
        _find(data.get("categories", []), category_id)
    return _for_each_selected(data, ids, lambda acc: acc.__setitem__("category_id", category_id))


def bulk_add_tags(data: dict, ids: Iterable[str], tag_ids: Iterable[str]) -> int:
    tag_ids = list(tag_ids)
    for tag_id in tag_ids:
        _find(data.get("tags", []), tag_id)

    def _add(acc: dict) -> None:
        existing = acc.setdefault("tag_ids", [])
        for tag_id in tag_ids:
            if tag_id not in existing:
                existing.append(tag_id)

    return _for_each_selected(data, ids, _add)


def bulk_remove_tags(data: dict, ids: Iterable[str], tag_ids: Iterable[str]) -> int:
    tag_id_set = set(tag_ids)

    def _remove(acc: dict) -> None:
        acc["tag_ids"] = [t for t in acc.get("tag_ids", []) if t not in tag_id_set]

    return _for_each_selected(data, ids, _remove)


def bulk_delete_accounts(data: dict, ids: Iterable[str]) -> int:
    return sum(1 for account_id in list(ids) if remove_account_everywhere(data, account_id))


def format_export_text(accounts: list, include_password: bool = False,
                        include_email_password: bool = False) -> str:
    """Plain-text export body. Passwords are omitted unless explicitly opted in."""
    lines = []
    for i, acc in enumerate(accounts, 1):
        lines.append(f"Account {i}: {acc.get('nickname', '')}")
        lines.append(f"  Riot Username : {acc.get('username', '')}")
        if include_password:
            lines.append(f"  Riot Password : {acc.get('password', '')}")
        if acc.get('rank'):
            lines.append(f"  Rank          : {acc.get('rank', '')}")
        if acc.get('email'):
            lines.append(f"  Email         : {acc.get('email', '')}")
        if acc.get('email_password') and include_email_password:
            lines.append(f"  Email Password: {acc.get('email_password', '')}")
        if acc.get('email_url'):
            lines.append(f"  Email Website : {acc.get('email_url', '')}")
        if acc.get('purchased_from'):
            lines.append(f"  Purchased From: {acc.get('purchased_from', '')}")
        if acc.get('purchase_price'):
            lines.append(f"  Purchase Price: {acc.get('purchase_price', '')}")
        if acc.get('purchase_date'):
            lines.append(f"  Purchase Date : {acc.get('purchase_date', '')}")
        if acc.get('notes'):
            lines.append(f"  Notes         : {acc.get('notes', '')}")
        lines.append("")
    return "\n".join(lines)


_EXPORT_KEYS = {
    "riot username": "username", "riot password": "password", "rank": "rank",
    "email": "email", "email password": "email_password", "email website": "email_url",
    "notes": "notes", "purchased from": "purchased_from", "purchase price": "purchase_price",
    "purchase date": "purchase_date",
}


def parse_import_text(text: str) -> list[dict]:
    """Parse accounts from this app's text export, or from 'username:password' lines.

    Returns dicts with nickname/username/password/rank/email/email_password/
    email_url/notes. Entries without a username are dropped.
    """
    out: list[dict] = []
    cur: dict | None = None
    last_key = ""
    for raw in text.splitlines():
        line = raw.rstrip()
        m = re.match(r"^Account \d+:\s*(.*)$", line)
        if m:
            cur = {"nickname": m.group(1).strip()}
            out.append(cur)
            last_key = ""
            continue
        if cur is not None:
            kv = re.match(r"^\s+([A-Za-z ]+?)\s*:\s?(.*)$", raw)  # raw: keep password spaces
            key = _EXPORT_KEYS.get(kv.group(1).strip().lower()) if kv else None
            if key:
                cur[key] = kv.group(2).strip() if key not in ("password", "email_password") else kv.group(2)
                last_key = key
            elif line and last_key == "notes":
                cur["notes"] += "\n" + line.strip()   # multi-line notes
            elif not line:
                last_key = ""
            continue
        # Plain list: user:pass, user;pass or user<TAB>pass (no export header seen yet)
        m = re.match(r"^\s*([^:;\t\s][^:;\t]*?)\s*[:;\t]\s*(.+?)\s*$", line)
        if m:
            out.append({"nickname": m.group(1), "username": m.group(1), "password": m.group(2)})
    return [a for a in out if a.get("username", "").strip()]


RESTRICTION_KINDS = ("", "ranked", "queue", "chat", "suspended", "banned")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def clean_restriction(r: dict | None) -> dict:
    """Validate the account form's restriction fields (kind, until YYYY-MM-DD, note)."""
    r = r or {}
    kind = r.get("kind", "") if r.get("kind", "") in RESTRICTION_KINDS else ""
    until = str(r.get("until") or "").strip()
    return {
        "restriction": kind,
        "restriction_until": until if kind and _DATE_RE.match(until) else "",
        "restriction_note": str(r.get("note") or "").strip()[:500] if kind else "",
    }

PASSWORD_HISTORY_LIMIT = 10


def remember_old_password(acc: dict, new_password: str) -> None:
    """Before *acc*'s password changes to *new_password*, keep the old one in its history."""
    old = acc.get("password", "")
    if not old or old == new_password:
        return
    hist = [h for h in acc.get("password_history", []) if h.get("password") != old]
    hist.insert(0, {"password": old, "changed_at": now_iso()})
    acc["password_history"] = hist[:PASSWORD_HISTORY_LIMIT]


def past_passwords(accounts: list) -> list[dict]:
    """[{password, account, current, at}] — one entry per distinct password, newest first."""
    entries = []
    for a in accounts:
        name = a.get("nickname") or a.get("username") or ""
        if a.get("password"):
            entries.append({"password": a["password"], "account": name, "current": True,
                            "at": a.get("updated_at") or a.get("created_at") or ""})
        for h in a.get("password_history", []):
            entries.append({"password": h.get("password", ""), "account": name, "current": False,
                            "at": h.get("changed_at", "")})
    entries.sort(key=lambda e: e["at"], reverse=True)
    seen, out = set(), []
    for e in entries:
        if e["password"] and e["password"] not in seen:
            seen.add(e["password"])
            out.append(e)
    return out
