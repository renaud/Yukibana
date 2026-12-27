from growth import doubling_time


def test_three_doublings_in_72_hours():
    assert round(doubling_time(100000, 800000, 72), 6) == 24


def test_culture_that_did_not_grow():
    assert doubling_time(100000, 100000, 48) == 0
