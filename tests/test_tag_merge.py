"""Merging tag A into tag B must reassign all accounts, de-dupe tag_ids, and
remove A — never leave an account holding the same tag twice.

Run directly: python tests/test_tag_merge.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vault_app import organization  # noqa: E402


def test_merge_tags_reassigns_and_dedupes():
    data = {"accounts": [
        {"id": "acc-1", "tag_ids": []},   # only holds A
        {"id": "acc-2", "tag_ids": []},   # holds both A and B already
        {"id": "acc-3", "tag_ids": []},   # holds neither
    ], "tags": []}
    a = organization.add_tag(data, "EU")
    b = organization.add_tag(data, "Europe")
    organization.bulk_add_tags(data, ["acc-1"], [a["id"]])
    organization.bulk_add_tags(data, ["acc-2"], [a["id"], b["id"]])

    organization.merge_tags(data, a["id"], b["id"])

    by_id = {acc["id"]: acc for acc in data["accounts"]}
    assert by_id["acc-1"]["tag_ids"] == [b["id"]], "acc-1 should now hold only B"
    assert by_id["acc-2"]["tag_ids"] == [b["id"]], "acc-2 must not end up with B twice"
    assert by_id["acc-3"]["tag_ids"] == [], "unrelated account must be untouched"
    assert [t["id"] for t in data["tags"]] == [b["id"]], "tag A must be removed"
    assert len(data["accounts"]) == 3, "merging tags must never delete accounts"

    print("test_merge_tags_reassigns_and_dedupes: OK")


def test_merge_tag_into_itself_raises():
    data = {"accounts": [], "tags": []}
    a = organization.add_tag(data, "Solo")
    try:
        organization.merge_tags(data, a["id"], a["id"])
        raise AssertionError("expected OrgError merging a tag into itself")
    except organization.OrgError:
        pass
    print("test_merge_tag_into_itself_raises: OK")


if __name__ == "__main__":
    test_merge_tags_reassigns_and_dedupes()
    test_merge_tag_into_itself_raises()
    print("All tag-merge tests passed.")
