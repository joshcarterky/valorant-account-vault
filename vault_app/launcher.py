"""
Windows-only Riot Client launcher and login automation.

Strategy
--------
1. Launch RiotClientServices.exe via subprocess.
2. Poll pygetwindow until a window whose title contains a known Riot string appears.
3. Activate that window, wait for the login form (CEF-based web UI) to settle.
4. Click the approximate centre of the username field, clear it, then paste
   credentials via the clipboard — clipboard paste is the only reliable way
   to inject arbitrary Unicode / special-character passwords through pyautogui.
5. Tab to the password field, paste, press Enter.
6. Immediately wipe the clipboard.
7. Inform the caller via a status callback so the UI can show live progress.

Coordinate calibration
----------------------
The Riot Client login form is rendered inside a Chromium Embedded Framework
view.  Exact pixel positions vary if Riot ever changes the layout.  The current
defaults work for the 1280 × 720 default window:

  username field  ≈ (50 %, 42 %) of the window rect
  password field  ≈ reached via a single Tab press from username

If the form shifts, adjust _USERNAME_REL_X / _USERNAME_REL_Y.  See README for
a step-by-step recalibration guide.

NOTE: This module does NOT touch the game process, read/write game memory, or
call any private Riot API.  It simulates exactly what a human user would do.
"""

from __future__ import annotations

import subprocess
import threading
import time
from typing import Callable

import pyautogui
import pygetwindow as gw

# Fraction of window width/height where the username field sits.
# Riot Client v134+ has a left-panel layout; field is ~13% from left, ~30% from top.
_USERNAME_REL_X = 0.13
_USERNAME_REL_Y = 0.30

_RIOT_TITLE_FRAGMENTS = ("Riot Client", "RIOT CLIENT")
_LOGIN_POLL_TIMEOUT = 45   # seconds
_FORM_SETTLE_DELAY = 5.0   # seconds after window appears before typing

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.05


# ─── Public entry point ────────────────────────────────────────────────────────

def launch_and_login(
    riot_path: str,
    username: str,
    password: str,
    status_cb: Callable[[str], None],
) -> None:
    """Start the automation in a daemon thread; report progress via *status_cb*."""
    t = threading.Thread(
        target=_run,
        args=(riot_path, username, password, status_cb),
        daemon=True,
    )
    t.start()


# ─── Internal logic ────────────────────────────────────────────────────────────

def _run(
    riot_path: str,
    username: str,
    password: str,
    cb: Callable[[str], None],
) -> None:
    try:
        cb("Launching Riot Client…")
        try:
            subprocess.Popen([riot_path])
        except FileNotFoundError:
            cb(f"⚠ Riot Client not found at:\n{riot_path}\nCheck Settings → Riot Client Path.")
            return
        except OSError as exc:
            cb(f"⚠ Failed to launch Riot Client: {exc}")
            return

        cb("Waiting for login window…")
        win = _wait_for_window(_LOGIN_POLL_TIMEOUT, cb)
        if win is None:
            cb("⚠ Timed out waiting for the Riot Client login window.")
            return

        # Give the embedded browser time to render the login form.
        cb("Login window detected — waiting for form to load…")
        time.sleep(_FORM_SETTLE_DELAY)

        # Re-find the window after the settle delay — Riot Client often
        # restarts itself, making the original handle stale (error 1400).
        fresh = _find_riot_window()
        if fresh:
            win = fresh

        # Bring window to front using win32gui for reliability.
        try:
            import ctypes
            import win32gui
            hwnd = win.getHandle() if hasattr(win, 'getHandle') else win._hWnd
            ctypes.windll.user32.ShowWindow(hwnd, 9)   # SW_RESTORE
            ctypes.windll.user32.SetForegroundWindow(hwnd)
        except Exception:
            try:
                win.activate()
            except Exception:
                pass
        time.sleep(0.6)

        # Re-fetch one more time in case activate() triggered another restart.
        fresh = _find_riot_window()
        if fresh:
            win = fresh

        cb("Filling credentials…")
        _fill_credentials(win, username, password)

        cb(
            "Credentials submitted.\n"
            "If 2FA is enabled, enter your verification code in the Riot Client."
        )

    except pyautogui.FailSafeException:
        cb("⚠ Fail-safe triggered (mouse moved to corner). Automation stopped.")
    except Exception as exc:
        cb(f"⚠ Unexpected error: {exc}")


def _wait_for_window(timeout: int, cb: Callable[[str], None]):
    deadline = time.monotonic() + timeout
    tick = 0
    while time.monotonic() < deadline:
        win = _find_riot_window()
        if win:
            return win
        dots = "." * (tick % 4)
        cb(f"Waiting for login window{dots}")
        tick += 1
        time.sleep(1.0)
    return None


def _find_riot_window():
    for fragment in _RIOT_TITLE_FRAGMENTS:
        wins = gw.getWindowsWithTitle(fragment)
        if wins:
            return wins[0]
    return None


def _fill_credentials(win, username: str, password: str) -> None:
    """Click username field, paste username, Tab to password, paste password, Enter."""
    wx = win.left
    wy = win.top
    ww = win.width
    wh = win.height

    ux = wx + int(ww * _USERNAME_REL_X)
    uy = wy + int(wh * _USERNAME_REL_Y)

    # Click username field and clear any pre-filled text.
    pyautogui.click(ux, uy)
    time.sleep(0.3)
    pyautogui.hotkey("ctrl", "a")
    time.sleep(0.1)

    _clipboard_type(username)

    # Tab to password field.
    pyautogui.press("tab")
    time.sleep(0.25)
    pyautogui.hotkey("ctrl", "a")
    time.sleep(0.1)

    _clipboard_type(password)

    pyautogui.press("enter")


def _clipboard_type(text: str) -> None:
    """Paste *text* via clipboard so all Unicode / special chars work, then wipe."""
    try:
        import pyperclip
        pyperclip.copy(text)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(0.25)
        pyperclip.copy("")
    except ImportError:
        # Fallback: slow typewrite (may mangle special chars).
        pyautogui.typewrite(text, interval=0.04)
