from types import SimpleNamespace as S
from main import _start_size


def test_start_size():
    assert _start_size([S(width=2560, height=1440)]) == (1600, 900)
    assert _start_size([S(width=1366, height=768)]) == (1229, 652)
    assert _start_size([S(width=2560, height=1440), S(width=1280, height=720)]) == (1152, 612)
    assert _start_size([S(width=800, height=600)]) == (820, 560)
    assert _start_size([]) == (1020, 700)
