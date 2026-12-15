import os
import sys
import webview
from pathlib import Path
from vault_app.api import VaultAPI


def _base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS)
    return Path(__file__).parent


def _run_headless_launch(creds_file: str) -> None:
    """Elevated launcher mode: read creds from temp file, automate Riot Client."""
    import json, time, tempfile
    from vault_app import launcher

    try:
        with open(creds_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        os.remove(creds_file)
    except Exception:
        return

    def _cb(msg):
        # Write status to a side-car file the main process polls
        try:
            with open(creds_file + ".status", "w", encoding="utf-8") as f:
                f.write(msg)
        except Exception:
            pass

    import threading
    done = threading.Event()
    original_cb = _cb

    def _cb_done(msg):
        original_cb(msg)
        if msg.startswith("Credentials submitted") or msg.startswith("⚠"):
            done.set()

    launcher.launch_and_login(
        riot_path=data.get("riot_path", ""),
        username=data.get("username", ""),
        password=data.get("password", ""),
        status_cb=_cb_done,
    )
    # Wait up to 90 seconds for automation to finish
    done.wait(timeout=90)
    time.sleep(3)  # let status file be read before process exits


def _start_size(screens=None) -> tuple[int, int]:
    """Open wide enough for every list column (~1720px), but never bigger than the smallest monitor."""
    # ponytail: sizes to the smallest screen so it fits wherever Windows places it; no saved window state.
    try:
        screens = screens if screens is not None else webview.screens
        sw = min(s.width for s in screens)
        sh = min(s.height for s in screens)
    except Exception:
        return 1020, 700
    return max(820, min(1720, int(sw * 0.9))), max(560, min(900, int(sh * 0.85)))


def main() -> None:
    # Headless launcher mode — invoked elevated via Task Scheduler
    if len(sys.argv) >= 3 and sys.argv[1] == "--headless-launch":
        _run_headless_launch(sys.argv[2])
        return

    # Normal UI mode — never elevated, WebView2 works reliably
    api = VaultAPI()
    html_path = _base_dir() / "ui" / "index.html"
    webview.settings['OPEN_DEVTOOLS_IN_DEBUG'] = False
    width, height = _start_size()
    window = webview.create_window(
        title="Valorant Account Vault",
        url=html_path.as_uri(),
        js_api=api,
        width=width,
        height=height,
        min_size=(820, 560),
        background_color="#0D0D14",
        frameless=False,
        easy_drag=False,
        text_select=False,
    )
    api._window = window
    storage = Path(os.environ.get("APPDATA", Path.home())) / "ValorantAccountVault" / "webview"
    storage.mkdir(parents=True, exist_ok=True)
    webview.start(debug=False, private_mode=False, storage_path=str(storage))


if __name__ == "__main__":
    main()
