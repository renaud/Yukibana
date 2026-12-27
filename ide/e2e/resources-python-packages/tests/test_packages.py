import pytest


def test_division():
    with pytest.raises(ZeroDivisionError):
        1 / 0
