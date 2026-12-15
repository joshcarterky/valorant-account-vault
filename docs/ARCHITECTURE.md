# Architecture
_Last synced with code: 2026-12-14_

## System design
A pywebview window hosts a local HTML/JS front end (`ui/index.html`). JS calls Python
through `window.pywebview.api.<method>()`, which maps to public methods on
`vault_app.api.VaultAPI`. All state lives in Python; JS renders and calls back.

```
ui/*.js  --pywebview bridge-->  VaultAPI (api.py)
                                  |-- vault.py        encrypted file I/O
                                  |-- organization.py categories/tags/views/bulk ops (pure functions on the data dict)
                                  |-- crosshairs.py   crosshair codes, import/export
                                  |-- launcher.py     Riot Client automation (elevated subprocess)
                                  |-- updater.py      GitHub Releases updates
                                  `-- config.py       plaintext UI/config JSON
```

## Subsystems & responsibilities
| Component | Responsibility | Key files |
|---|---|---|
| Bridge / API | Every JS-callable method, error wrapping (`_ok`/`_err`), persistence (`_flush`) | `vault_app/api.py` |
| Vault | PBKDF2 key derivation, Fernet encrypt/decrypt, schema migration, atomic writes, backups | `vault_app/vault.py` |
| Organization | Categories, tags, saved views, ordering, bulk ops, launch tracking | `vault_app/organization.py` |
| Crosshairs | Validate/store/import/export Valorant crosshair profile codes | `vault_app/crosshairs.py`, `ui/app-crosshairs.js`, `ui/crosshair-*.js` |
| Launcher | Start Riot Client, find login window, paste credentials via clipboard | `vault_app/launcher.py`, `main.py --headless-launch` |
| Updater | Check latest release, download + SHA-256 verify, run silent installer | `vault_app/updater.py`, `ui/app-updater.js` |
| Version | Single version string | `vault_app/version.py` |
| UI core | API proxy, init/unlock flow, modals, settings panel | `ui/app-core.js` |
| UI accounts | Account form (add/edit, copy/paste, show/hide), cards, delete | `ui/app-accounts.js` |
| UI query/render/organize | Search, filters, sort, views, sidebar, managers | `ui/app-query.js`, `ui/app-render.js`, `ui/app-organize.js` |
| Best Settings | Static reference tab, info only | `ui/app-pro-settings.js` |

## Data flow
- Unlock: JS `unlock_vault(pw)` -> `vault.load_vault` -> decrypted dict kept in `VaultAPI._data`.
- Mutations: API method changes `_data` (often via `organization.*`) -> `_flush()` -> `vault.save_vault` (atomic).
- Passwords: `get_accounts()` strips passwords; `get_account_for_edit` / `get_account_password` return them on demand.
- Launch: API writes creds to a temp file, starts `main.py --headless-launch` elevated via Task Scheduler; status is passed back through a `.status` side-car file, then `evaluate_js`.
- Update: on vault screen, JS `check_for_update` -> `start_update_download` -> poll `get_update_status` -> `install_update` (runs installer, destroys window). Inno `[Run] Check: WizardSilent` relaunches the app.

## Data storage
- `%USERPROFILE%\.valorant_vault\vault.enc` - `[32-byte salt][Fernet token]`, schema v2
- `%USERPROFILE%\.valorant_vault\config.json` - plaintext: Riot path, UI prefs, protected flag, auto-key (no-password mode)
- `%USERPROFILE%\.valorant_vault\debug.log` - DEBUG log; must never contain vault contents
- `%APPDATA%\ValorantAccountVault\webview` - WebView2 profile
- Install dir: Inno `{autopf}` with `PrivilegesRequired=lowest` (per-user)

## External integrations
- Riot Client (UI automation only, no API)
- GitHub REST `GET /repos/{UPDATE_REPO}/releases/latest` + release asset downloads (HTTPS, stdlib urllib)

## Key decisions
See docs/DECISIONS.md (D-001..D-003).
