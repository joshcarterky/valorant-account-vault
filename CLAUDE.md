# Valorant Account Vault - Claude instructions

## Purpose
Local, encrypted Riot/Valorant account manager and launcher for Windows. Stores
credentials in an encrypted vault, organizes accounts, stores crosshair codes,
and auto-fills the Riot Client login. Josh's own app.

## Stack & versions
- Python 3.11.9 (`.venv`), pywebview 6.2.1 (WebView2 / pythonnet 3.1.0)
- cryptography 49.0.0 (PBKDF2-HMAC-SHA256 + Fernet), PyAutoGUI 0.9.54, PyGetWindow 0.0.9, pyperclip 1.11.0
- Front end: vanilla HTML/CSS/JS in `ui/` (no framework, no bundler)
- Packaging: PyInstaller 6.22.3 (onedir, `ValorantAccountVault.spec`) + Inno Setup 6.7.3 (`installer.iss`)
- Tests: pytest 9.2.0 · Target: Windows 10/11 only

## Key directories
- `main.py` - entry point; also the elevated `--headless-launch` mode
- `vault_app/` - Python backend (`api.py` is the JS bridge; see docs/ARCHITECTURE.md)
- `ui/` - front end; scripts load in the order listed at the bottom of `index.html`
- `tests/` - pytest suite · `assets/` - icon + bundled fonts
- `docs/` - project docs; `docs/screenshots/` - UI captures
- `build/`, `dist/`, `releases/` - build output and old builds (git-ignored)

## Commands (run on Windows, from repo root)
- Run: `launch.bat` (or `.venv\Scripts\python.exe main.py`)
- Test: `.venv\Scripts\python.exe -m pytest -q tests`
- Build: `build.bat` -> `dist\ValorantAccountVault_Setup.exe` + `.sha256`
- Release steps: docs/TESTING.md "Releasing an update"

## Project rules & restrictions
- **Never change anything inside Valorant** or touch the game process/memory/private Riot APIs (Vanguard risk). Automation is keyboard/mouse only.
- Never log, print or export decrypted vault data except through the opt-in export dialog. `self._data` holds plaintext credentials.
- Bump `vault_app/version.py` for every release; nothing else holds the version.
- Show Josh mockups before changing the UI's look; UI direction is the dark dense list view.
- Git: commit from Windows (Desktop Commander). The Linux device shell can't delete files, so git run there leaves stale `.git/*.lock` files.
- Don't enable UPX or add network calls beyond the updater without a reason (Defender heuristics, see KNOWN_ISSUES KI-001).

## Current priorities
- Repo: https://github.com/joshcarterky/valorant-account-vault (public). Verify an in-app update end to end with 1.3.1
- Defender false-positive hardening (KI-001)
- Details: docs/DEVELOPMENT_STATUS.md

## Docs
- Glossary: docs/GLOSSARY.md (use these terms exactly in code, docs and replies)
- Status: docs/DEVELOPMENT_STATUS.md · Architecture: docs/ARCHITECTURE.md
- Decisions: docs/DECISIONS.md · Issues: docs/KNOWN_ISSUES.md · Tests & releases: docs/TESTING.md
- Changes: docs/CHANGELOG.md · User guide: README.md
