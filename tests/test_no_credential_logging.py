"""Decrypted credentials must never reach debug.log (KI-002 regression)."""
import logging
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import api as api_mod  # noqa: E402


def test_get_accounts_does_not_log_credentials(caplog):
    vapi = api_mod.VaultAPI.__new__(api_mod.VaultAPI)   # skip config/disk side effects
    vapi._data = {"accounts": [{"id": "a1", "nickname": "n", "username": "SECRET_USER_x9",
                                "password": "SECRET_PASS_x9", "email_password": "SECRET_MAIL_x9"}]}
    with caplog.at_level(logging.DEBUG):
        vapi.get_accounts()
    assert "SECRET_" not in caplog.text
