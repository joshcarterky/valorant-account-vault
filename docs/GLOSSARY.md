# Glossary
| Term | Meaning | In code | Not to be confused with |
|---|---|---|---|
| Vault | The encrypted file holding all accounts and organization data | `vault.enc`, `vault.py`, `VaultAPI._data` | config.json (plaintext) |
| Master password | User password that derives the vault key | `_password` | Riot password |
| No-password mode | Vault encrypted with a random auto-key stored in config | `protected: false`, `auto_key` | an unencrypted vault |
| Account | One Riot login entry (nickname, username, password, rank, email...) | `accounts[]` | Riot ID / tracker profile |
| Category | One-per-account colored group | `category_id` | Tag |
| Tag | Many-per-account label | `tag_ids` | Category |
| Saved view | Stored search/filter/sort snapshot | `saved_views` | view mode (grid/list) |
| Launch | Start Riot Client and auto-fill the login | `launch_account`, `launcher.py` | starting Valorant itself |
| Crosshair | Stored Valorant crosshair profile code | `crosshairs.py` | in-game settings (never modified) |
| Best Settings | Info-only video settings reference tab | `app-pro-settings.js` | anything that changes the game |
| Release | GitHub release tagged `vX.Y.Z` with Setup.exe + .sha256 | `updater.UPDATE_REPO` | a local build in `dist/` |
| Hash file | `ValorantAccountVault_Setup.exe.sha256` release asset | `HASH_ASSET` | - |
