"""Deleting a category must never delete accounts — they become uncategorized.

Run directly: python tests/test_category_delete_orphans.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import organization  # noqa: E402


def test_delete_category_orphans_accounts_not_deletes_them():
    data = {
        "accounts": [
            {"id": "acc-1", "category_id": None, "tag_ids": []},
            {"id": "acc-2", "category_id": None, "tag_ids": []},
        ],
        "categories": [],
        "category_orders": {"__all__": ["acc-1", "acc-2"]},
    }
    cat = organization.add_category(data, "Main Accounts")
    organization.bulk_move_to_category(data, ["acc-1", "acc-2"], cat["id"])
    organization.set_account_order(data, cat["id"], ["acc-2", "acc-1"])

    assert len(data["accounts"]) == 2
    assert all(acc["category_id"] == cat["id"] for acc in data["accounts"])

    organization.delete_category(data, cat["id"])

    # Accounts must survive, unaffected in every other field.
    assert len(data["accounts"]) == 2, "deleting a category must never delete accounts"
    assert data["accounts"][0]["id"] == "acc-1"
    assert data["accounts"][1]["id"] == "acc-2"
    # But they are now uncategorized.
    assert all(acc["category_id"] is None for acc in data["accounts"])
    # And the category itself, plus its manual order, are gone.
    assert data["categories"] == []
    assert cat["id"] not in data["category_orders"]

    print("test_delete_category_orphans_accounts_not_deletes_them: OK")


def test_delete_unknown_category_raises():
    data = {"accounts": [], "categories": []}
    try:
        organization.delete_category(data, "does-not-exist")
        raise AssertionError("expected OrgError for unknown category id")
    except organization.OrgError:
        pass
    print("test_delete_unknown_category_raises: OK")


if __name__ == "__main__":
    test_delete_category_orphans_accounts_not_deletes_them()
    test_delete_unknown_category_raises()
    print("All category-delete tests passed.")
