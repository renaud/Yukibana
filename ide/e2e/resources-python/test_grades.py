import unittest

from grades import mean


class TestMean(unittest.TestCase):
    def test_mean(self):
        self.assertEqual(mean([4.0, 6.0]), 5.0)
