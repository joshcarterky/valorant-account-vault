# Development Status
- **Version:** 1.3.0 (`vault_app/version.py`)
- **Current milestone:** M-001 Distribution & updates
- **Overall status:** feature-complete for personal use; distribution pipeline not live yet
- **Last verified:** 2026-12-14 - `pytest -q tests` 35 passed; `build.bat` produced Setup.exe 1.3.0 + .sha256; copy/paste layout checked in headless Chromium (not in the real WebView2 window)

## Completed (verified)
- Encrypted vault (schema v2, v1 migration, atomic writes), password / no-password modes
- Categories, tags, saved views, 18 sort modes, filters, bulk ops, drag ordering
- Export dialog with opt-in password inclusion
- Riot Client launch + auto-fill, launch tracking
- Crosshair vault (profile codes, import/export, per-account link)
- Best Video Settings tab (info only)
- Copy/paste buttons on username, Riot password, email, email password (account form)
- Updater code: check, SHA-256-verified download, silent install + relaunch (unit-tested; no live release yet)
- Plaintext credential logging removed (KI-002)

## In progress
- M-001: `UPDATE_REPO` set to `joshcarterky/valorant-account-vault`; repo and first release not created yet

## Outstanding
- Public GitHub repo for releases + first tagged release
- End-to-end update test (install 1.3.0, publish 1.3.1, update in-app)
- Copy/paste + updater UI check inside the real app window
- Defender hardening: `upx=False`, Microsoft false-positive submission, code signing later

## Blockers
- Creating the public repo + release needs Josh's approval (gh CLI on his PC is signed in as joshcarterky)

## Known problems (details in KNOWN_ISSUES.md)
- KI-001 Defender ML false positive risk · KI-002 old debug.log may still hold credentials · KI-003 updater not configured

## Next tasks
1. Create public repo `joshcarterky/valorant-account-vault`, publish `v1.3.0` release with Setup.exe + .sha256
2. Bump to 1.3.1, publish, verify the in-app update end to end
3. Set `upx=False` in the spec, rebuild, re-check Defender

## Session log
### 2026-07-01 - 2026-10-07 (summary)
- Organization features, export safety, keyboard shortcuts, crosshair vault, Best Settings tab, UI redesign mockups; Defender quarantine restored 2026-09-15.

### 2026-12-14
- Changed files: `ui/index.html`, `ui/styles.css`, `ui/app-accounts.js`, `ui/app-updater.js`, `vault_app/api.py`, `vault_app/updater.py`, `vault_app/version.py`, `installer.iss`, `build.bat`, `.gitignore`, tests, docs
- Build/test: 35 tests passed; build.bat succeeded (v1.3.0)
- Decisions: D-001 GitHub Releases, D-002 prompt-then-install, D-003 single version source
- Repo tidy: screenshots -> `docs/screenshots/`, old test builds -> `releases/archive/`, build log -> `build/`
- Commits: ccffcbf, 71ecdfa, f937cc2, 6ee775e (+ docs/organize commit)
- Open: KI-002 old log cleanup needs Josh's OK; KI-003 repo name
- Next: task 1 above
