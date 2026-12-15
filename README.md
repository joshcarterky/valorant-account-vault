# Valorant Account Vault

A local, encrypted account switcher/launcher for Riot/Valorant accounts.  
All data stays on your machine — no telemetry, no cloud sync. The only network call is the update check against this project's GitHub Releases (see [Updates](#updates)).

---

## What it does

- Stores Riot account credentials in an AES-encrypted local vault protected by a master password (or an auto-generated key if you opt out of a password).
- Displays accounts in a card grid, compact grid, or sortable list view.
- Organizes accounts with custom color-coded categories, tags, favorites, and an archive.
- Searches across all fields with `field:value` prefixes (e.g. `rank:diamond tag:NA`), plus an advanced filter panel and 18 sort modes with correct Valorant rank ordering.
- Bulk-selects accounts for favorite/archive/categorize/tag/export/delete operations, with drag-and-drop custom ordering.
- Launches the Riot Client and auto-fills the username and password fields via keyboard/mouse simulation — exactly as a human would. Tracks launch counts and last-used times.
- Never touches the game process, game memory, or any private Riot API.

---

## Requirements

| Requirement | Notes |
|---|---|
| Python 3.11+ | [python.org](https://python.org) |
| WebView2 Runtime | Built into Windows 11; on Windows 10 install from [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) |
| Riot Client installed | Default path assumed: `C:\Riot Games\Riot Client\RiotClientServices.exe` |

---

## Setup in VS Code

### 1 — Clone / open the folder

Open the `valorant-account-vault` folder in VS Code.

### 2 — Create a virtual environment

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

If execution policy blocks the script:
```powershell
Set-ExecutionPolicy -Scope Process Bypass
.venv\Scripts\Activate.ps1
```

### 3 — Install dependencies

```powershell
pip install -r requirements.txt
```

### 4 — Run the app

```powershell
python main.py
```

VS Code launch config — create `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Run Vault",
      "type": "python",
      "request": "launch",
      "program": "${workspaceFolder}/main.py",
      "console": "integratedTerminal"
    }
  ]
}
```

Then press **F5** to launch.

---

## First run

1. The lock screen asks how to protect your vault:
   - **Master Password** (minimum 6 characters) — required every time the app opens.
   - **No Password** — the vault is still encrypted on disk, but with an auto-generated key stored in the local config, so it opens instantly. You can switch modes later in Settings.
2. A master password is run through PBKDF2-HMAC-SHA256 (600 000 iterations) to derive an encryption key — the password itself is never stored anywhere.
3. An empty vault file is created at `%USERPROFILE%\.valorant_vault\vault.enc`.

> **Important:** there is no password recovery. If you forget your master password, delete `vault.enc` and start over.

### Upgrading from an older version

Vaults created before the organization features (categories/tags/etc.) are migrated automatically the first time they're opened. Before migrating, the app copies the still-encrypted vault file to `vault.enc.bak-<timestamp>` — a one-time backup you can restore by renaming it back to `vault.enc`. No credentials are altered by migration.

---

## Adding accounts

Click **Add Account** (or press **Ctrl+N**) → fill in:

| Field | Notes |
|---|---|
| Nickname | Display name, e.g. "Main", "Smurf 1" |
| Riot Username | Your Riot login username (required) |
| Password | Riot account password, stored encrypted (required) |
| Rank | Current Valorant rank — used by rank sorting and `rank:` search |
| Category | One category per account (create them in Manage Categories) |
| Tags | Any number of tags per account |
| Favorite / Archived | Favorites pin to their own sidebar view; archived accounts are hidden from All Accounts |
| Tracker.gg URL | Optional — auto-generated from the nickname if blank |
| Email recovery | Optional email + email password + webmail link for account recovery |
| Notes | Optional free text |

The editor warns (non-blocking) if the username or email duplicates another account.

---

## Organizing accounts

- **Sidebar** — smart views (All / Favorites / Recently Used / Never Used / Uncategorized / Archived) plus your custom categories with live counts. Collapsible to an icon rail.
- **Categories** — name, description, color, and icon. Deleting a category never deletes its accounts; they just become Uncategorized.
- **Tags** — lightweight colored labels. Tags can be merged (all accounts on the source tag move to the target).
- **Search** — free text matches nickname/username/email/notes; prefixes narrow by field: `rank:diamond`, `tag:NA`, `category:smurfs`, `user:name`, `email:@gmail`, `notes:text`.
- **Filters** — panel with rank range, category/tag multi-select, favorite/archived/missing-tracker/duplicate flags, and date ranges. Active filters show as removable chips.
- **Sort** — 18 modes including rank (unknown ranks always sort last), last used, launch count, and date added. **Custom Order** enables drag-and-drop reordering (or the per-card move up/down buttons) with an independent order per category.
- **Bulk actions** — select accounts via their checkboxes (or press **A** for all visible) and a floating toolbar appears: favorite, archive/restore, move to category, add/remove tags, export, delete.
- **Views** — comfortable grid, compact grid, or a sortable list table (keys **1/2/3**).

---

## Keyboard shortcuts

| Key | Action |
|---|---|
| Ctrl+F | Focus search |
| Ctrl+N | Add account |
| Ctrl+Shift+N | Manage categories |
| A | Select all visible accounts |
| 1 / 2 / 3 | Grid / compact / list view |
| Escape | Close modal, or clear the current selection |

Shortcuts never fire while you're typing in a text field.

---

## Exporting

Export (toolbar button, per-card button, or bulk toolbar) always opens an options dialog first. The export file is **plain, unencrypted text** — so the Riot password and email recovery password are excluded unless you explicitly tick their checkboxes.

---

## Launching an account

1. Click **Launch** on any account card.
2. The app opens the Riot Client, waits for the login window, then pastes your credentials via the clipboard and presses Enter.
3. A live status modal shows each step.
4. **If 2FA is enabled** on the account, the app stops after submitting credentials and tells you to enter the code manually in the Riot Client. It makes no attempt to intercept or auto-fill 2FA.

---

## Settings

Click the **Settings** button (top-right gear icon) to:

- Change the **Riot Client executable path** (default: `C:\Riot Games\Riot Client\RiotClientServices.exe`).
- **Change your master password** — the vault is re-encrypted with a new random salt.
- **Lock the vault** — clears credentials from memory and returns to the lock screen.

---

## Updates

After you unlock the vault, the app checks the project's latest GitHub release. If a newer version exists you'll see an **Update Available** prompt with the release notes:

- **Update Now** downloads the installer, verifies its SHA-256 hash, closes the app, installs silently and reopens it.
- **Later** dismisses it until next launch. You can check any time in **Settings › Updates**.

Nothing about your vault is sent anywhere; the check only reads public release info. Builds before 1.3.0 have no updater and need a manual install once.

Maintainers: release steps are in [docs/TESTING.md](docs/TESTING.md#releasing-an-update).

---

## Recalibrating login-form coordinates

The Riot Client login form is rendered in a Chromium Embedded Framework (CEF) view.  
If Riot updates the layout and auto-fill stops landing in the right fields, follow these steps:

### Step 1 — Find the field position

1. Launch the Riot Client manually and wait for the login form to appear.
2. Hover your mouse over the **username input field**.
3. Open Python and run:

```python
import pyautogui, time
time.sleep(3)   # 3 seconds to position your mouse
print(pyautogui.position())
```

Note the `(x, y)` coordinates printed.

### Step 2 — Convert to relative fractions

In `vault_app/launcher.py`, two constants control the click target:

```python
_USERNAME_REL_X = 0.50   # fraction of window width
_USERNAME_REL_Y = 0.42   # fraction of window height
```

To convert absolute coordinates to relative:

```
_USERNAME_REL_X = (mouse_x - window.left) / window.width
_USERNAME_REL_Y = (mouse_y - window.top)  / window.height
```

You can get `window.left / top / width / height` with:

```python
import pygetwindow as gw
w = gw.getWindowsWithTitle("Riot Client")[0]
print(w.left, w.top, w.width, w.height)
```

### Step 3 — Update the constants

Edit the two constants in `vault_app/launcher.py` and save.  
The password field is reached via a single **Tab** press from the username field — this rarely changes.

---

## Security notes

- Master password is **never stored** on disk or in memory after unlocking.  
  The derived Fernet key is held in memory only while the vault is unlocked.
- The vault file format: `[32-byte random salt][Fernet ciphertext]`.  
  A new salt is generated every time the password is changed.
- Everything with user-chosen names — accounts, categories, tags, saved views, custom ordering — lives inside the encrypted vault. The plaintext `config.json` holds only ambient UI mechanics (theme, view mode, sidebar state, Riot Client path — and the auto-key when running in No Password mode).
- Vault writes are atomic (temp file + fsync + rename), so a crash mid-save can't corrupt the vault.
- Exports are opt-in about passwords: the export dialog excludes them unless you tick the include boxes.
- Credentials are pasted via the system clipboard and the clipboard is **immediately wiped** after pasting.
- The automation only uses `pyautogui` keyboard/mouse events — no process injection, no API hooking, no memory reading.

---

## Windows-specific features

The following features are Windows-only:

- `pygetwindow` window detection
- `pyautogui` keyboard/mouse simulation
- `pyperclip` clipboard operations
- `pywebview` with the WebView2 (Edge-based) renderer

The vault encryption and UI are cross-platform, but the launcher automation will not work on macOS/Linux.
