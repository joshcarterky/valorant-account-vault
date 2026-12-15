# Testing & Releases
- **Build:** `build.bat` (PyInstaller + Inno Setup + SHA-256 file), output in `dist\`
- **Test framework:** pytest (`tests/`)
- **Run all tests:** `.venv\Scripts\python.exe -m pytest -q tests`
- **Targeted:** `.venv\Scripts\python.exe -m pytest -q tests/test_updater.py`
- **Coverage expectations:** pure logic in `vault_app/` (vault, organization, crosshairs, updater) gets unit tests; UI and Riot automation are checked manually.

## Manual verification checklist
- [ ] Unlock (password and no-password modes)
- [ ] Add / edit account; copy + paste buttons on all four fields; show/hide password
- [ ] Launch an account into the Riot Client
- [ ] Crosshair copy; Best Settings tab opens
- [ ] Settings > Updates shows the right version; Check for Updates responds

## Releasing an update
1. Bump `__version__` in `vault_app/version.py` (e.g. `1.3.1`); add a CHANGELOG entry.
2. Run tests, then `build.bat`.
3. Commit, tag `v1.3.1`.
4. On GitHub: new release, tag `v1.3.1` (not draft, not pre-release). Upload both
   `dist\ValorantAccountVault_Setup.exe` and `dist\ValorantAccountVault_Setup.exe.sha256`.
   The release description is shown to users as the release notes.
5. On a machine with the previous version: open the app, unlock, accept the prompt; confirm it reinstalls and reopens on the new version.

## Known testing limitations
- Launch automation needs a real Riot Client and UAC.
- Clipboard and update UI behaviour is only fully testable in the real WebView2 window.
- No live update test yet (no release source, KI-003).
