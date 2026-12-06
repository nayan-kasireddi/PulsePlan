import json
from datetime import datetime, timezone, timedelta


def extract_records(payload):
    """Find biometric records in the Sensor Bio response."""

    if isinstance(payload, list):
        return payload

    if isinstance(payload, dict):

        # Look for the common response structures.
        for key in ["data", "biometrics", "records", "results", "items"]:
            value = payload.get(key)

            if isinstance(value, list):
                return value

            if isinstance(value, dict):
                try:
                    return extract_records(value)
                except ValueError:
                    pass

        # Handle a single biometric record.
        if "timestamp" in payload:
            return [payload]

    raise ValueError("Could not locate biometric records.")


def safe_number(value):
    """Convert valid positive measurements to numbers."""

    try:
        number = float(value)

        if number <= 0:
            return None

        return number

    except (TypeError, ValueError):
        return None


def normalize_biometrics(payload):
    """Convert Sensor Bio data into Green Light's standard format."""

    records = extract_records(payload)
    normalized = []

    for record in records:

        if not isinstance(record, dict):
            continue

        timestamp = record.get("timestamp")

        if timestamp is None:
            continue

        try:
            timestamp = int(timestamp)
            offset = int(record.get("tz_offset_mins", 0))

            utc_time = datetime.fromtimestamp(
                timestamp / 1000,
                tz=timezone.utc
            )

            local_tz = timezone(timedelta(minutes=offset))
            local_time = utc_time.astimezone(local_tz)

        except (ValueError, TypeError, OverflowError, OSError):
            continue

        biometric = {
            "source": "sensorbio",

            "timestamp_ms": timestamp,
            "timestamp_utc": utc_time.isoformat(),
            "timestamp_local": local_time.isoformat(),
            "timezone_offset_minutes": offset,

            "state": record.get("state"),

            "heart_rate_bpm": safe_number(record.get("bpm")),
            "hrv_value": safe_number(record.get("hrv")),
            "respiratory_rate": safe_number(record.get("brpm")),
            "spo2_percent": safe_number(record.get("spo2")),

            "resting_heart_rate_bpm": safe_number(
                record.get("resting_bpm")
            ),

            "resting_hrv_value": safe_number(
                record.get("resting_hrv")
            ),

            "additional_biometrics": (
                record.get("additional_biometrics") or {}
            )
        }

        normalized.append(biometric)

    normalized.sort(key=lambda x: x["timestamp_ms"])

    return normalized


if __name__ == "__main__":
    print("Green Light normalization module loaded.")
