import os
import sys

from grades import mean

average = mean([4.0, 5.0, 6.0])
print("The mean is", average)
name = input("Your name: ")
print("Hello", name, "from", os.path.basename(sys.base_prefix))
