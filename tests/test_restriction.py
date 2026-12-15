"""Ban / restriction status: validated in Python, badge + countdown in ui/app-core.js."""
import json, re, shutil, subprocess
from pathlib import Path
import pytest
from vault_app import organization

def test_clean_restriction():
    c = organization.clean_restriction
    assert c(None) == {"restriction": "", "restriction_until": "", "restriction_note": ""}
    assert c({"kind": "ranked", "until": "2027-01-03", "note": " left early "}) == \
        {"restriction": "ranked", "restriction_until": "2027-01-03", "restriction_note": "left early"}
    assert c({"kind": "hacked", "until": "2027-01-03", "note": "x"})["restriction"] == ""
    assert c({"kind": "banned", "until": "soon"})["restriction_until"] == ""
    assert c({"kind": "", "note": "stale"})["restriction_note"] == ""


SRC = (Path(__file__).parent.parent / "ui" / "app-core.js").read_text(encoding="utf-8")
JS = re.search(r"const RESTRICTION_LABELS = .*?\nfunction restrictionInfo\(.*?\n\}", SRC, re.S).group(0)


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_restriction_info():
    cases = [
        {"restriction": "ranked", "restriction_until": "2026-12-18"},
        {"restriction": "ranked", "restriction_until": "2026-12-14"},
        {"restriction": "banned", "restriction_until": "2026-01-01"},
        {"restriction": "chat"},
        {"restriction": ""},
    ]
    js = JS + f"\nconst now = new Date('2026-12-15T12:00:00');" \
         f"console.log(JSON.stringify({json.dumps(cases)}.map(a => {{ const r = restrictionInfo(a, now); return r && r.label; }})))"
    out = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    assert out == ["Ranked · 4d", None, "Banned", "Chat", None]
