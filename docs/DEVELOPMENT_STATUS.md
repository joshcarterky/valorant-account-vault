# Development Status
- **Version:** 1.3.1 (`vault_app/version.py`), released 2026-12-15
- **Current milestone:** M-001 Distribution & updates
- **Overall status:** feature-complete; public on GitHub, v1.3.0 released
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
- M-001: repo public at github.com/joshcarterky/valorant-account-vault; v1.3.0 released 2026-12-14; live check + download + hash verified

## Outstanding
- Public GitHub repo for releases + first tagged release
- End-to-end update test (install 1.3.0, publish 1.3.1, update in-app)
- Copy/paste + updater UI check inside the real app window
- Defender hardening: `upx=False`, Microsoft false-positive submission, code signing later

## Blockers
- None

## Known problems (details in KNOWN_ISSUES.md)
- KI-001 Defender ML false positive risk · KI-002 old debug.log may still hold credentials · KI-003 live in-app install not yet verified

## Next tasks
0. Josh: open installed 1.3.0, accept the 1.3.1 update prompt, confirm it reinstalls, reopens and shows What's New (closes KI-003)
1. Josh tests 1.3.0 on his PC (installed over 1.2; vault backed up in `.valorant_vault\backup-before-1.3.0-*`)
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
- Open: KI-002 old log cleanup needs Josh's OK; KI-003 live install test with 1.3.1
- Published: repo created, master pushed, tag + release v1.3.0 (Setup.exe + .sha256)
- Next: task 1 above

### 2026-12-15
- Shipped v1.3.1 (PRs #1-#9): wider/remembered window, master-password fix, tracker links, account import, purchased-from, restriction status, password generator + history, What's New.
- Josh tested the combined build (test/batch-1) before release. Release built to build\rel because his test exe held dist\ open.
