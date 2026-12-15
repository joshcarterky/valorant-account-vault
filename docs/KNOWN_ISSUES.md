# Known Issues

## KI-001: Windows Defender ML false positive (Trojan:Win32/Bearfoos.A!ml) - severity: high - status: open
- **Repro:** Install an unsigned build; Defender may quarantine the exe (happened 2026-09-15).
- **Suspected cause:** UPX packing (`upx=True` in the spec), PyInstaller bootloader, keyboard/window/clipboard automation, unsigned, zero prevalence. The updater (downloads and runs an exe) adds to the profile.
- **Attempted fixes:** Defender exclusions on Josh's PC + restore (suppression only).
- **Next step:** set `upx=False` in `EXE()` and `COLLECT()`, rebuild, submit to Microsoft as a false positive; Authenticode signing long term.

## KI-002: Old debug.log may contain plaintext credentials - severity: critical - status: fixed-unverified
- **Repro:** Builds before 6ee775e logged `self._data` in `get_accounts()`.
- **Fix:** commit 6ee775e logs only whether the vault is loaded; regression test `tests/test_no_credential_logging.py`.
- **Next step:** delete `%USERPROFILE%\.valorant_vault\debug.log` on every machine that ran an old build (needs Josh's OK); consider rotating sensitive passwords.

## KI-003: No published release yet - severity: medium - status: open
- **Cause:** `UPDATE_REPO = "joshcarterky/valorant-account-vault"` is set (2026-12-14), but the repo/release doesn't exist yet; the check treats GitHub's 404 as "no update".
- **Next step:** create the public repo, publish `v1.3.0` (docs/TESTING.md). Users on 1.2 or older must install 1.3.x manually once.
