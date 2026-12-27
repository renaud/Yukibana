from growth import doubling_time

start = float(input("Cells at the start (per mL): "))
end = float(input("Cells at the end (per mL): "))
hours = float(input("Hours between the two counts: "))

print("Doubling time:", round(doubling_time(start, end, hours), 1), "hours")
