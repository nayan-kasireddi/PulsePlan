import json
from sensorbio import get_biometrics

print("Downloading Sensor Bio records...")

data = get_biometrics()

if data is not None:
    with open("sensorbio_raw.json", "w") as file:
        json.dump(data, file, indent=2)

    print("\nData successfully saved to sensorbio_raw.json")
    print(f"Records saved: {len(data['data'])}")
else:
    print("Download failed. No file was saved.")
