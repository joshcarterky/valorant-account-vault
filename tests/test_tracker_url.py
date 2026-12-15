"""trackerUrl() in ui/app-core.js: custom URL wins, else built from a Riot ID nickname."""
import json, re, shutil, subprocess
from pathlib import Path
import pytest

SRC = (Path(__file__).parent.parent / "ui" / "app-core.js").read_text(encoding="utf-8")
FN = re.search(r"function trackerUrl\(acc\) \{.*?\n\}", SRC, re.S).group(0)
CASES = [
    ({"nickname": "BOPY#654"}, "https://tracker.gg/valorant/profile/riot/BOPY%23654/overview"),
    ({"nickname": "DANIEL #MQGA"}, "https://tracker.gg/valorant/profile/riot/DANIEL%23MQGA/overview"),
    ({"nickname": "big guy # na1 "}, "https://tracker.gg/valorant/profile/riot/big%20guy%23na1/overview"),
    ({"nickname": "LEAGUE PBE"}, ""),
    ({"nickname": "#nope"}, ""),
    ({"nickname": "x#y", "tracker_url": " https://custom "}, "https://custom"),
]


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_tracker_url():
    js = FN + f"\nconsole.log(JSON.stringify({json.dumps([c for c, _ in CASES])}.map(trackerUrl)))"
    out = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout
    assert json.loads(out) == [want for _, want in CASES]
