# Changelog

## [1.3.1] - 2026-12-15
### Added
- Import accounts (Import button next to Export): reads this app's text export or a username:password list; skips usernames already in the vault.
- Ban / restriction status per account: Restrictions section in the account form, Status column with badges and days left, Restricted and Banned filters.
- Purchased From, price and date in the account form (and in export/import).
- Password generator and "use a past password" buttons on the Riot Password field; old passwords are kept (last 10) in the encrypted vault.
- Tracker column links for every Riot ID nickname (Name#TAG).
- The window remembers its size, position and maximized state.
- What's New dialog once after an in-app update.
### Fixed
- Window opened at 1020x700 and cut off the Launches, Crosshair, Tracker and Actions columns. It now opens at up to 1720x900, sized to fit the smallest monitor.
- Settings > Add Master Password failed on vaults created in no-password mode (they use 1 key-derivation iteration; the switch always decrypted with 600k).

## [1.3.0] - 2026-12-14
### Added
- In-app updater (GitHub Releases): launch check, update prompt with release notes, download progress, SHA-256 verification, silent install + relaunch. Settings > Updates shows the version and a Check for Updates button.
- Copy and paste buttons on Riot username, Riot password, email and email password in the Add/Edit Account form.
### Changed
- Version now lives in `vault_app/version.py`; `build.bat` passes it to the installer and writes the `.sha256` file.
### Fixed
- Decrypted vault data (all usernames/passwords) was written to `debug.log` on every account list load.

## [1.2] - 2026-10
### Added
- Crosshair vault (profile codes, import/export, link a crosshair to an account).
- Best Video Settings tab (reference only).
- Fonts bundled in the build.

## [1.0] - 2026-07-01
### Added
- Categories, tags, saved views, 18 sort modes, filters, view modes, bulk select/favorite/archive/drag-drop, export-safety dialog, keyboard shortcuts, accessibility pass, launch tracking.
- v1 -> v2 vault schema migration and atomic encrypted writes.
### Fixed
- First-run crash creating `.valorant_vault`; intermittent "Failed to connect" on startup.
