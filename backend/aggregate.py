import json
from collections import defaultdict
from statistics import mean


def average(values):
    return round(mean(values), 2) if values else None


def aggregate_biometrics(records):
    """
    Group normalized biometric readings by local calendar date
    and calculate daily summaries.
    """

    daily_data = defaultdict(list)

    for record in records:
        timestamp = record.get("timestamp_local")

        if not timestamp:
            continue

        date = timestamp[:10]
        daily_data[date].append(record)

    daily_summaries = []

    for date, readings in sorted(daily_data.items()):

        heart_rates = [
            r["heart_rate_bpm"]
            for r in readings
            if r.get("heart_rate_bpm") is not None
        ]

        hrv_values = [
            r["hrv_value"]
            for r in readings
            if r.get("hrv_value") is not None
        ]

        respiratory_rates = [
            r["respiratory_rate"]
            for r in readings
            if r.get("respiratory_rate") is not None
        ]

        spo2_values = [
            r["spo2_percent"]
            for r in readings
            if r.get("spo2_percent") is not None
        ]

        summary = {
            "date": date,
            "source": "sensorbio",

            "reading_count": len(readings),

            "heart_rate": {
                "average_bpm": average(heart_rates),
                "minimum_bpm": min(heart_rates) if heart_rates else None,
                "maximum_bpm": max(heart_rates) if heart_rates else None,
                "valid_readings": len(heart_rates)
            },

            "hrv": {
                "average": average(hrv_values),
                "valid_readings": len(hrv_values)
            },

            "respiratory_rate": {
                "average": average(respiratory_rates),
                "valid_readings": len(respiratory_rates)
            },

            "spo2": {
                "average_percent": average(spo2_values),
                "minimum_percent": min(spo2_values) if spo2_values else None,
                "valid_readings": len(spo2_values)
            }
        }

        daily_summaries.append(summary)

    return daily_summaries


if __name__ == "__main__":

    print("Loading normalized biometric data...")

    with open("normalized_biometrics.json", "r") as file:
        records = json.load(file)

    print(f"Loaded {len(records)} biometric readings.")

    print("Aggregating daily measurements...")

    summaries = aggregate_biometrics(records)

    with open("daily_biometrics.json", "w") as file:
        json.dump(summaries, file, indent=4)

    print(f"\nCreated {len(summaries)} daily summaries.")

    print("\nDaily biometric summaries:")
    print(json.dumps(summaries, indent=4))

    print("\nSaved to daily_biometrics.json")
