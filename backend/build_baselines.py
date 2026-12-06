import json
from datetime import date
from statistics import median

with open("daily_biometrics.json", "r") as f:
    daily_data = json.load(f)

today = date.today().isoformat()

# Exclude today's potentially incomplete data.
complete_days = [
    day for day in daily_data
    if day["date"] < today
]

complete_days.sort(key=lambda x: x["date"])

# Use the latest seven available days.
baseline_days = complete_days[-7:]

if len(baseline_days) < 5:
    raise ValueError(
        f"Only {len(baseline_days)} complete days available. "
        "At least 5 are required."
    )

metrics = {
    "average_heart_rate_bpm": (
        "heart_rate", "average_bpm"
    ),
    "average_hrv_value": (
        "hrv", "average"
    ),
    "average_respiratory_rate": (
        "respiratory_rate", "average"
    ),
    "average_spo2_percent": (
        "spo2", "average_percent"
    )
}

baselines = {
    "calculation_method": "Median of daily averages",
    "days_used": [day["date"] for day in baseline_days],
    "baseline_values": {}
}

for metric_name, (category, field) in metrics.items():
    values = []

    for day in baseline_days:
        metric = day.get(category, {})
        value = metric.get(field)
        count = metric.get("valid_readings", 0)

        if value is not None and count > 0:
            values.append(value)

    if values:
        baselines["baseline_values"][metric_name] = {
            "value": round(median(values), 2),
            "valid_days": len(values)
        }
    else:
        baselines["baseline_values"][metric_name] = None

with open("baselines.json", "w") as f:
    json.dump(baselines, f, indent=2)

print("Personal baselines created!")
print(json.dumps(baselines, indent=2))
print("\nSaved to baselines.json")
