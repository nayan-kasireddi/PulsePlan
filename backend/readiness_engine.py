import json
from google import genai

def calculate_readiness_from_data(daily_data, baseline_data):
    if not daily_data:
        raise ValueError("No daily biometric data found.")

    if not isinstance(baseline_data, dict) or "baseline_values" not in baseline_data:
        raise ValueError("Invalid baseline data format.")

    # Select the latest available day without modifying the input.
    latest = sorted(daily_data, key=lambda x: x["date"])[-1]
    baselines = baseline_data["baseline_values"]

    metrics = {
        "heart_rate": {
            "daily_category": "heart_rate",
            "daily_field": "average_bpm",
            "baseline_key": "average_heart_rate_bpm",
            "direction": "higher",
            "threshold": 5,
            "weight": 10
        },
        "hrv": {
            "daily_category": "hrv",
            "daily_field": "average",
            "baseline_key": "average_hrv_value",
            "direction": "lower",
            "threshold": 10,
            "weight": 10
        },
        "respiratory_rate": {
            "daily_category": "respiratory_rate",
            "daily_field": "average",
            "baseline_key": "average_respiratory_rate",
            "direction": "higher",
            "threshold": 5,
            "weight": 10
        },
        "spo2": {
            "daily_category": "spo2",
            "daily_field": "average_percent",
            "baseline_key": "average_spo2_percent",
            "direction": "lower",
            "threshold": 1,
            "weight": 10
        }
    }

    score = 100
    results = {}

    for name, config in metrics.items():
        daily_metric = latest.get(config["daily_category"], {})
        current = daily_metric.get(config["daily_field"])
        readings = daily_metric.get("valid_readings", 0)

        baseline_info = baselines.get(config["baseline_key"])

        if (
            current is None
            or readings <= 0
            or baseline_info is None
        ):
            results[name] = {"status": "insufficient_data"}
            continue

        baseline = baseline_info["value"]

        if baseline == 0:
            results[name] = {"status": "invalid_baseline"}
            continue

        change = current - baseline
        percentage_change = (change / baseline) * 100
        penalty = 0

        if config["direction"] == "higher":
            concerning_change = percentage_change
        else:
            concerning_change = -percentage_change

        if name == "spo2":
            concerning_change = baseline - current

        if concerning_change > config["threshold"]:
            excess = concerning_change - config["threshold"]

            if name == "spo2":
                penalty = min(25, excess * 10)
            else:
                penalty = min(
                    25,
                    (excess / 5) * config["weight"]
                )

        score -= penalty

        results[name] = {
            "current_value": round(current, 2),
            "baseline_value": round(baseline, 2),
            "change": round(change, 2),
            "percentage_change": round(percentage_change, 2),
            "valid_readings": readings,
            "status": (
                "notable_deviation"
                if penalty > 0
                else "within_prototype_threshold"
            ),
            "score_penalty": round(penalty, 2)
        }

    available_metrics = sum(
        1 for result in results.values()
        if "current_value" in result
    )

    if available_metrics < 2:
        final_status = "insufficient_data"
        final_score = None
    else:
        final_score = round(max(0, min(100, score)), 1)
        final_status = "experimental"

    return {
        "date": latest["date"],
        "score": final_score,
        "status": final_status,
        "metrics_available": available_metrics,
        "metrics": results,
        "disclaimer": (
            "Experimental prototype score. Not clinically validated "
            "and not intended for medical diagnosis or treatment."
        )
    }


def calculate_readiness():
    with open("daily_biometrics.json", "r") as file:
        daily_data = json.load(file)

    with open("baselines.json", "r") as file:
        baseline_data = json.load(file)

    output = calculate_readiness_from_data(daily_data, baseline_data)

    with open("readiness_result.json", "w") as file:
        json.dump(output, file, indent=2)

    return output


if __name__ == "__main__":
    result = calculate_readiness()
    print("\nGREEN LIGHT READINESS REPORT")
    print("=" * 35)
    print(json.dumps(result, indent=2))
    print("\nSaved to readiness_result.json")
