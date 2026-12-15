from types import SimpleNamespace as S
from main import _start_size


def test_start_size():
    assert _start_size([S(width=2560, height=1440)]) == (1720, 900)
    assert _start_size([S(width=1366, height=768)]) == (1229, 652)
    assert _start_size([S(width=2560, height=1440), S(width=1280, height=720)]) == (1152, 612)
    assert _start_size([S(width=800, height=600)]) == (820, 560)
    assert _start_size([]) == (1020, 700)


def test_saved_geometry():
    from main import _saved_geometry
    screens = [S(x=0, y=0, width=2560, height=1440), S(x=2560, y=-719, width=2560, height=1440)]
    ok = {"width": 1500, "height": 800, "x": 100, "y": 50}
    assert _saved_geometry(ok, screens) == (1500, 800, 100, 50)
    assert _saved_geometry({**ok, "x": 3000, "y": -600}, screens) == (1500, 800, 3000, -600)  # second monitor
    assert _saved_geometry({**ok, "x": 6000}, screens) is None      # monitor unplugged
    assert _saved_geometry({**ok, "x": -32000, "y": -32000}, screens) is None  # minimized coords
    assert _saved_geometry({**ok, "width": 300}, screens) is None   # below min size
    assert _saved_geometry({}, screens) is None
