"""Rank sorting must use real Valorant rank order, not alphabetical, and must
place unknown/custom rank values after all recognized ranks in BOTH
directions. Ties must break by nickname for a stable, deterministic order.

This mirrors the frontend's RANK_WEIGHTS table in ui/app-query.js — there is
no shared Python/JS module for it (the account schema doesn't validate rank
server-side), so this test re-implements the same weight table and the same
comparator logic to verify the *algorithm* is sound. If ui/app-query.js's
RANK_WEIGHTS table is ever changed, update this table too.

Run directly: python tests/test_rank_sort.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

RANK_WEIGHTS = {
    'UNRANKED': 0,
    'IRON 1': 1, 'IRON 2': 2, 'IRON 3': 3,
    'BRONZE 1': 4, 'BRONZE 2': 5, 'BRONZE 3': 6,
    'SILVER 1': 7, 'SILVER 2': 8, 'SILVER 3': 9,
    'GOLD 1': 10, 'GOLD 2': 11, 'GOLD 3': 12,
    'PLATINUM 1': 13, 'PLATINUM 2': 14, 'PLATINUM 3': 15,
    'DIAMOND 1': 16, 'DIAMOND 2': 17, 'DIAMOND 3': 18,
    'ASCENDANT 1': 19, 'ASCENDANT 2': 20, 'ASCENDANT 3': 21,
    'IMMORTAL 1': 22, 'IMMORTAL 2': 23, 'IMMORTAL 3': 24,
    'RADIANT': 25,
}
UNKNOWN = float('inf')


def rank_weight(rank):
    key = (rank or 'UNRANKED').upper().strip()
    return RANK_WEIGHTS.get(key, UNKNOWN)


def nickname_key(acc):
    return (acc.get('nickname') or acc.get('username') or '').lower()


def sort_by_rank(accounts, ascending):
    def cmp_key(acc):
        w = rank_weight(acc.get('rank'))
        # Unknown ranks (inf) always sort after known ranks regardless of
        # direction — negate the weight for descending so Python's stable
        # sort still puts "highest first" without a second reversed pass.
        primary = w if ascending else (w if w == UNKNOWN else -w)
        return (w == UNKNOWN, primary, nickname_key(acc))
    return sorted(accounts, key=cmp_key)


def test_ascending_order_is_lowest_to_highest():
    accounts = [
        {"nickname": "A", "rank": "Radiant"},
        {"nickname": "B", "rank": "Iron 1"},
        {"nickname": "C", "rank": "Diamond 2"},
        {"nickname": "D", "rank": "Unranked"},
    ]
    result = [a["nickname"] for a in sort_by_rank(accounts, ascending=True)]
    assert result == ["D", "B", "C", "A"], result
    print("test_ascending_order_is_lowest_to_highest: OK")


def test_descending_order_is_highest_to_lowest():
    accounts = [
        {"nickname": "A", "rank": "Radiant"},
        {"nickname": "B", "rank": "Iron 1"},
        {"nickname": "C", "rank": "Diamond 2"},
        {"nickname": "D", "rank": "Unranked"},
    ]
    result = [a["nickname"] for a in sort_by_rank(accounts, ascending=False)]
    assert result == ["A", "C", "B", "D"], result
    print("test_descending_order_is_highest_to_lowest: OK")


def test_unknown_ranks_sort_last_in_both_directions():
    accounts = [
        {"nickname": "Zed", "rank": "Custom Weird Rank"},
        {"nickname": "Amy", "rank": "Gold 2"},
        {"nickname": "Bob", "rank": ""},  # blank -> treated as Unranked, NOT unknown
        {"nickname": "Cid", "rank": "Not A Real Rank"},
    ]
    asc = [a["nickname"] for a in sort_by_rank(accounts, ascending=True)]
    desc = [a["nickname"] for a in sort_by_rank(accounts, ascending=False)]
    # Bob (blank -> Unranked, weight 0) is a real recognized rank, so it comes
    # before the two genuinely-unknown custom strings in both directions.
    assert asc == ["Bob", "Amy", "Cid", "Zed"], asc
    assert desc == ["Amy", "Bob", "Cid", "Zed"], desc
    print("test_unknown_ranks_sort_last_in_both_directions: OK")


def test_equal_rank_ties_break_by_nickname():
    accounts = [
        {"nickname": "Zoe", "rank": "Gold 1"},
        {"nickname": "Abby", "rank": "Gold 1"},
        {"nickname": "Mike", "rank": "Gold 1"},
    ]
    asc = [a["nickname"] for a in sort_by_rank(accounts, ascending=True)]
    desc = [a["nickname"] for a in sort_by_rank(accounts, ascending=False)]
    assert asc == ["Abby", "Mike", "Zoe"], asc
    assert desc == ["Abby", "Mike", "Zoe"], desc
    print("test_equal_rank_ties_break_by_nickname: OK")


def test_falls_back_to_username_when_nickname_blank():
    accounts = [
        {"nickname": "", "username": "zzz_user", "rank": "Silver 1"},
        {"nickname": "", "username": "aaa_user", "rank": "Silver 1"},
    ]
    result = [a["username"] for a in sort_by_rank(accounts, ascending=True)]
    assert result == ["aaa_user", "zzz_user"], result
    print("test_falls_back_to_username_when_nickname_blank: OK")


if __name__ == "__main__":
    test_ascending_order_is_lowest_to_highest()
    test_descending_order_is_highest_to_lowest()
    test_unknown_ranks_sort_last_in_both_directions()
    test_equal_rank_ties_break_by_nickname()
    test_falls_back_to_username_when_nickname_blank()
    print("All rank-sort tests passed.")
