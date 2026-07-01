"""Export must never leak Riot/email passwords into the plain-text file
unless the user explicitly opts in — this is the whole point of the
export-options dialog. Exercises the pure formatter directly, without
touching the tempfile/notepad.exe side effect in api.py.

Run directly: python tests/test_export_options.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import organization  # noqa: E402


def _account():
    return {
        "nickname": "Main", "username": "user1", "password": "hunter2",
        "rank": "Diamond 2", "email": "a@b.com", "email_password": "emailpass",
        "email_url": "https://mail.example.com", "notes": "some note",
    }


def test_passwords_excluded_by_default():
    text = organization.format_export_text([_account()])
    assert "hunter2" not in text
    assert "emailpass" not in text
    assert "user1" in text
    assert "Diamond 2" in text
    assert "a@b.com" in text
    assert "some note" in text


def test_include_password_flag_adds_riot_password_only():
    text = organization.format_export_text([_account()], include_password=True)
    assert "hunter2" in text
    assert "emailpass" not in text


def test_include_email_password_flag_adds_email_password_only():
    text = organization.format_export_text([_account()], include_email_password=True)
    assert "hunter2" not in text
    assert "emailpass" in text


def test_both_flags_include_both_passwords():
    text = organization.format_export_text(
        [_account()], include_password=True, include_email_password=True
    )
    assert "hunter2" in text
    assert "emailpass" in text


if __name__ == "__main__":
    test_passwords_excluded_by_default()
    test_include_password_flag_adds_riot_password_only()
    test_include_email_password_flag_adds_email_password_only()
    test_both_flags_include_both_passwords()
    print("All export-options tests passed.")
