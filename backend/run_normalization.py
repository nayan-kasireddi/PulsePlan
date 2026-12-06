import json
from normalize import normalize_biometrics

print("Loading raw Sensor Bio data...")

with open("sensorbio_raw.json", "r") as file:
    raw_data = json.load(file)

print(f"Raw records: {len(raw_data['data'])}")

print("\nNormalizing biometric records...")

normalized = normalize_biometrics(raw_data)

with open("normalized_biometrics.json", "w") as file:
    json.dump(normalized, file, indent=2)

print("\nNormalization completed!")
print(f"Normalized records: {len(normalized)}")
print("Saved to normalized_biometrics.json")
