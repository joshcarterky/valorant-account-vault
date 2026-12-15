"""
Crosshair Vault — pure functions over the decrypted vault dict.

Crosshairs live in the same encrypted vault file as accounts, under
data["crosshairs"]. Accounts may carry an optional "crosshair_id" link.
Like organization.py: no file I/O here, api.py persists via _flush().

The profile code string is the source of truth. It is stored exactly as the
user pasted it (outer whitespace trimmed) and is what gets copied back to the
clipboard. Nothing here re-generates a code from parsed settings.
"""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Iterable

EXPORT_FORMAT = "valorant-account-vault/crosshairs"
EXPORT_VERSION = 1

MAX_NAME = 60
MAX_CODE = 2000
MAX_TAG = 30
MAX_TAGS = 12

# A plausible code: version digit(s), then semicolon-separated tokens.
_CODE_SHAPE_RE = re.compile(r"^\d+(;[^;\s]*)+;?$")


class CrosshairError(Exception):
    """Validation failure surfaced to the UI as a readable message."""
    pass


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ─── Schema ─────────────────────────────────────────────────────────────────

def ensure_schema(data: dict) -> dict:
    """Additive, backward-compatible: older vaults simply lack the key."""
    if not isinstance(data.get("crosshairs"), list):
        data["crosshairs"] = []
    return data


# ─── Code validation ────────────────────────────────────────────────────────

def normalize_code(code: str) -> str:
    """Trim outer whitespace only. The code itself is never rewritten."""
    return (code or "").strip()


def check_code(code: str) -> str | None:
    """Raise on unusable input; return a warning string for odd-looking codes.

    Odd codes are still saved — Riot adds keys over time and the vault must
    never refuse a code the game itself would accept.
    """
    if not code:
        raise CrosshairError("Profile code cannot be empty.")
    if len(code) > MAX_CODE:
        raise CrosshairError("Profile code is too long.")
    if any(ch.isspace() for ch in code):
        return "Code contains spaces or line breaks — Valorant may reject it."
    if not _CODE_SHAPE_RE.match(code):
        return "This doesn't look like a Valorant profile code (expected something like 0;P;c;5;...)."
    tokens = code.split(";")
    if not code.startswith("0;"):
        return "Unusual code version — it should normally start with \"0;\"."
    if "P" not in tokens:
        return "No primary (P) section found — the preview may be inaccurate."
    return None


def _code_key(code: str) -> str:
    """Comparison key for duplicate detection (ignores a trailing semicolon)."""
    return normalize_code(code).rstrip(";")


def find_duplicate(data: dict, code: str, exclude_id: str | None = None) -> dict | None:
    key = _code_key(code)
    for xh in data.get("crosshairs", []):
        if xh["id"] != exclude_id and _code_key(xh.get("code", "")) == key:
            return xh
    return None


# ─── Field cleaning ─────────────────────────────────────────────────────────

def clean_tags(tags: Iterable[str] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in tags or []:
        tag = str(raw or "").strip()[:MAX_TAG]
        if not tag or tag.lower() in seen:
            continue
        seen.add(tag.lower())
        out.append(tag)
        if len(out) >= MAX_TAGS:
            break
    return out


def _clean_fields(payload: dict) -> dict:
    name = str(payload.get("name") or "").strip()
    if not name:
        raise CrosshairError("Name cannot be empty.")
    if len(name) > MAX_NAME:
        raise CrosshairError(f"Name must be {MAX_NAME} characters or fewer.")
    code = normalize_code(str(payload.get("code") or ""))
    check_code(code)  # raises on empty / too long
    return {
        "name": name,
        "code": code,
        "tags": clean_tags(payload.get("tags")),
        "favorite": bool(payload.get("favorite", False)),
    }


def _find(data: dict, crosshair_id: str) -> dict:
    for xh in data.get("crosshairs", []):
        if xh["id"] == crosshair_id:
            return xh
    raise CrosshairError("Crosshair not found.")


# ─── CRUD ───────────────────────────────────────────────────────────────────

def save_crosshair(data: dict, payload: dict) -> dict:
    """Create (no id) or update (with id). Duplicate codes are the UI's call
    to warn about; this function allows them so an explicit save still works."""
    ensure_schema(data)
    fields = _clean_fields(payload)
    now = now_iso()
    xh_id = payload.get("id")
    if xh_id:
        xh = _find(data, xh_id)
        xh.update(fields)
        xh["updated_at"] = now
        return xh
    xh = {
        "id": str(uuid.uuid4()),
        **fields,
        "copies": 0,
        "created_at": now,
        "updated_at": now,
        "last_copied_at": None,
    }
    data["crosshairs"].append(xh)
    return xh


def delete_crosshairs(data: dict, ids: Iterable[str]) -> int:
    id_set = set(ids)
    before = len(data.get("crosshairs", []))
    data["crosshairs"] = [x for x in data.get("crosshairs", []) if x["id"] not in id_set]
    for acc in data.get("accounts", []):
        if acc.get("crosshair_id") in id_set:
            acc["crosshair_id"] = None
    return before - len(data["crosshairs"])


def set_favorite(data: dict, ids: Iterable[str], favorite: bool) -> int:
    id_set = set(ids)
    count = 0
    for xh in data.get("crosshairs", []):
        if xh["id"] in id_set:
            xh["favorite"] = bool(favorite)
            count += 1
    return count


def add_tag(data: dict, ids: Iterable[str], tag: str) -> int:
    tag = clean_tags([tag])
    if not tag:
        raise CrosshairError("Tag cannot be empty.")
    id_set = set(ids)
    count = 0
    for xh in data.get("crosshairs", []):
        if xh["id"] in id_set:
            xh["tags"] = clean_tags(list(xh.get("tags", [])) + tag)
            count += 1
    return count


def mark_copied(data: dict, crosshair_id: str) -> dict:
    xh = _find(data, crosshair_id)
    xh["copies"] = int(xh.get("copies", 0)) + 1
    xh["last_copied_at"] = now_iso()
    return xh


def set_account_crosshair(data: dict, account_id: str, crosshair_id: str | None) -> None:
    if crosshair_id:
        _find(data, crosshair_id)  # validate
    for acc in data.get("accounts", []):
        if acc["id"] == account_id:
            acc["crosshair_id"] = crosshair_id or None
            return
    raise CrosshairError("Account not found.")


# ─── Import / export ────────────────────────────────────────────────────────

def export_payload(data: dict, ids: Iterable[str] | None = None) -> dict:
    items = data.get("crosshairs", [])
    if ids is not None:
        id_set = set(ids)
        items = [x for x in items if x["id"] in id_set]
    return {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": now_iso(),
        "crosshairs": [
            {k: x.get(k) for k in ("name", "code", "tags", "favorite")}
            for x in items
        ],
    }


def _parse_import_entries(text: str) -> list[dict]:
    """Accepts our export JSON, a bare JSON list, or plain text with one code
    per line (optionally "Name: code" / "Name | code")."""
    text = (text or "").strip()
    if not text:
        raise CrosshairError("Nothing to import.")
    if text[0] in "{[":
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as exc:
            raise CrosshairError(f"Invalid JSON: {exc.msg} (line {exc.lineno}).")
        if isinstance(parsed, dict):
            parsed = parsed.get("crosshairs", [])
        if not isinstance(parsed, list):
            raise CrosshairError("JSON must contain a list of crosshairs.")
        entries = []
        for item in parsed:
            if isinstance(item, str):
                entries.append({"code": item})
            elif isinstance(item, dict):
                entries.append(item)
        return entries

    entries = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        name = ""
        for sep in (" | ", "|", ": "):
            if sep in line:
                left, right = line.split(sep, 1)
                if re.match(r"^\d+;", right.strip()):
                    name, line = left.strip(), right.strip()
                    break
        entries.append({"name": name, "code": line})
    return entries


def import_text(data: dict, text: str) -> dict:
    ensure_schema(data)
    entries = _parse_import_entries(text)
    added, duplicates, invalid = 0, 0, 0
    n = len(data["crosshairs"])
    for entry in entries:
        code = normalize_code(str(entry.get("code") or ""))
        if not code or len(code) > MAX_CODE:
            invalid += 1
            continue
        if find_duplicate(data, code):
            duplicates += 1
            continue
        n += 1
        payload = {
            "name": str(entry.get("name") or "").strip()[:MAX_NAME] or f"Imported {n}",
            "code": code,
            "tags": entry.get("tags") if isinstance(entry.get("tags"), list) else [],
            "favorite": bool(entry.get("favorite", False)),
        }
        try:
            save_crosshair(data, payload)
            added += 1
        except CrosshairError:
            invalid += 1
    return {"added": added, "duplicates": duplicates, "invalid": invalid}
