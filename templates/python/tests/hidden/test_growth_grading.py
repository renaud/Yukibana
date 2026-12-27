from growth import doubling_time


def test_one_doubling_in_a_day():
    assert round(doubling_time(50000, 100000, 24), 6) == 24


def test_culture_that_shrank():
    assert doubling_time(100000, 50000, 24) == 0
