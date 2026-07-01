"""Deleting a tag must never delete accounts — it's just stripped from tag_ids.

Run directly: python tests/test_tag_delete_orphans.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import organization  # noqa: E402


def test_delete_tag_orphans_accounts_not_deletes_them():
    data = {"accounts": [
        {"id": "acc-1", "tag_ids": []},
        {"id": "acc-2", "tag_ids": []},
    ], "tags": []}
    na = organization.add_tag(data, "NA")
    smurf = organization.add_tag(data, "Smurf")
    organization.bulk_add_tags(data, ["acc-1", "acc-2"], [na["id"], smurf["id"]])

    assert len(data["accounts"]) == 2
    assert set(data["accounts"][0]["tag_ids"]) == {na["id"], smurf["id"]}

    organization.delete_tag(data, na["id"])

    assert len(data["accounts"]) == 2, "deleting a tag must never delete accounts"
    for acc in data["accounts"]:
        assert na["id"] not in acc["tag_ids"]
        assert smurf["id"] in acc["tag_ids"], "unrelated tags must be untouched"
    assert [t["id"] for t in data["tags"]] == [smurf["id"]]

    print("test_delete_tag_orphans_accounts_not_deletes_them: OK")


def test_delete_unknown_tag_raises():
    data = {"accounts": [], "tags": []}
    try:
        organization.delete_tag(data, "does-not-exist")
        raise AssertionError("expected OrgError for unknown tag id")
    except organization.OrgError:
        pass
    print("test_delete_unknown_tag_raises: OK")


if __name__ == "__main__":
    test_delete_tag_orphans_accounts_not_deletes_them()
    test_delete_unknown_tag_raises()
    print("All tag-delete tests passed.")
