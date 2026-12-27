import sys
from importlib.metadata import version


def test_runtime() -> None:
    assert sys.version_info[:3] == (3, 14, 3)
    assert version("asyncpg") == "0.32.0"
