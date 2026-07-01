# Valorant Account Vault

A local, encrypted account switcher/launcher for Riot/Valorant accounts.  
All data stays on your machine — no network calls, no telemetry, no cloud sync.

---

## What it does

- Stores Riot account credentials in an AES-encrypted local vault protected by a master password.
- Displays accounts as a clean card grid.
- Launches the Riot Client and auto-fills the username and password fields via keyboard/mouse simulation — exactly as a human would.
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

1. The lock screen prompts you to **create a master password** (minimum 6 characters).
2. This password is run through PBKDF2-HMAC-SHA256 (600 000 iterations) to derive an encryption key — the password itself is never stored anywhere.
3. An empty vault file is created at `%USERPROFILE%\.valorant_vault\vault.enc`.

> **Important:** there is no password recovery. If you forget your master password, delete `vault.enc` and start over.

---

## Adding accounts

Click **Add Account** → fill in:

| Field | Notes |
|---|---|
| Nickname | Display name, e.g. "Main", "Smurf 1" |
| Riot Username | Your Riot login username |
| Password | Riot account password (stored encrypted) |
| Notes | Optional free text |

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
