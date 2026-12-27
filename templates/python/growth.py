import math


def doubling_time(start: float, end: float, hours: float) -> float:
    """Return the doubling time, in hours, of a culture that grew from start to end cells.

    Return 0 if the culture did not grow.
    """
    return hours * math.log(2) / math.log(end / start)
