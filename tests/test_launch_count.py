"""launch_count/last_used_at must only update on a genuine 'Credentials
submitted' success — never on a cancelled UAC prompt, missing Riot Client,
or a window-detection timeout.

This exercises the exact status-message branching api.py's launch_account()
uses (see vault_app/api.py, the `_status` closure), via the shared pure
helper organization.record_successful_launch(), without needing to fake a
pywebview window or spawn real elevation/subprocess calls.

Run directly: python tests/test_launch_count.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import organization  # noqa: E402


def _simulate_status_sequence(acc: dict, messages: list[str]) -> None:
    """Mirrors api.py's `_status` closure: only a message starting with
    'Credentials submitted' triggers the tracking hook."""
    for msg in messages:
        if msg.startswith("Credentials submitted"):
            organization.record_successful_launch(acc)


def test_successful_launch_increments_count_and_sets_last_used():
    acc = {"id": "acc-1", "launch_count": 0, "last_used_at": None}
    _simulate_status_sequence(acc, [
        "Launching Riot Client…",
        "Waiting for login window…",
        "Login window detected — waiting for form to load…",
        "Filling credentials…",
        "Credentials submitted.\nIf 2FA is enabled, enter your verification code in the Riot Client.",
    ])
    assert acc["launch_count"] == 1
    assert acc["last_used_at"] is not None

    print("test_successful_launch_increments_count_and_sets_last_used: OK")


def test_cancelled_or_failed_launch_never_counts():
    failure_sequences = [
        ["Waiting for elevation approval…", "⚠ Elevation was cancelled or failed."],
        ["Launching Riot Client…", "⚠ Riot Client not found at:\nC:\\bad\\path"],
        ["Launching Riot Client…", "Waiting for login window…",
         "⚠ Timed out waiting for the Riot Client login window."],
        ["Launching Riot Client…", "⚠ Fail-safe triggered (mouse moved to corner). Automation stopped."],
    ]
    for messages in failure_sequences:
        acc = {"id": "acc-1", "launch_count": 0, "last_used_at": None}
        _simulate_status_sequence(acc, messages)
        assert acc["launch_count"] == 0, f"must not count on: {messages}"
        assert acc["last_used_at"] is None, f"must not stamp last_used_at on: {messages}"

    print("test_cancelled_or_failed_launch_never_counts: OK")


def test_repeated_launches_accumulate():
    acc = {"id": "acc-1", "launch_count": 0, "last_used_at": None}
    for _ in range(3):
        _simulate_status_sequence(acc, ["Credentials submitted."])
    assert acc["launch_count"] == 3

    print("test_repeated_launches_accumulate: OK")


if __name__ == "__main__":
    test_successful_launch_increments_count_and_sets_last_used()
    test_cancelled_or_failed_launch_never_counts()
    test_repeated_launches_accumulate()
    print("All launch-count tests passed.")
