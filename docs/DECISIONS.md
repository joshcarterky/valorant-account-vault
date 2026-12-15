# Decisions

## D-001: Updates hosted on GitHub Releases - 2026-12-14 - final
- **Decision:** The updater reads the latest release of a public GitHub repo (`updater.UPDATE_REPO`).
- **Reasoning:** Free, HTTPS, no server to run; fits the free open-source distribution route.
- **Alternatives considered:** releases-only public repo (still possible with the same code), own web server.
- **Consequences:** Releases must include `ValorantAccountVault_Setup.exe` and `ValorantAccountVault_Setup.exe.sha256`; tags must be `vX.Y.Z`. Drafts/pre-releases are ignored.

## D-002: Prompt, then install - 2026-12-14 - final
- **Decision:** Check on launch (after unlock), show a prompt; the user chooses Update Now or Later. No silent auto-install.
- **Reasoning:** User stays in control; an update never interrupts a launch.
- **Consequences:** Update Now closes the app; installer runs `/SILENT` and relaunches it.

## D-003: Single version source - 2026-12-14 - final
- **Decision:** `vault_app/version.py` `__version__` is the only version. `build.bat` passes it to Inno Setup (`/DAppVersion`).
- **Consequences:** Forgetting to bump it means users won't be offered the update.

## D-004: Installer integrity = SHA-256 asset - 2026-12-14 - provisional
- **Decision:** Refuse any update whose release lacks a `.sha256` asset or whose download doesn't match it.
- **Reasoning:** Catches corrupt/partial downloads and swapped assets. Doesn't protect against a compromised GitHub account; code signing would.
- **Consequences:** Revisit when an Authenticode certificate is bought.
