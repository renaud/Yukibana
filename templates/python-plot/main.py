import matplotlib.pyplot as plt
import pandas as pd

data = pd.read_csv("measurements.csv")
print(data)

plt.plot(data["hours"], data["cells"], marker="o")
plt.xlabel("Time (hours)")
plt.ylabel("Cells per mL")
plt.title("Growth of a cell culture")
plt.show()
