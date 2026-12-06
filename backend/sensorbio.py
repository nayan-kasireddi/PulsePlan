import os
import httpx
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from dotenv import load_dotenv

load_dotenv()

BASE_URL = "https://api.sensorbio.com/v1/biometrics"
API_KEY = os.getenv("SENSORBIO_API_KEY")
USER_ID = os.getenv("SENSORBIO_USER_ID")
LAST_TIMESTAMP = os.getenv("SENSORBIO_LAST_TIMESTAMP", "0")

PAGE_LIMIT = 50
MAX_PAGES = 1000


def get_next_page_url(next_url):
    parsed = urlsplit(next_url)

    if parsed.scheme != "https":
        raise ValueError("Unexpected pagination URL scheme.")

    if parsed.hostname not in {"api.sensorbio.com", "api.getsensr.io"}:
        raise ValueError("Unexpected pagination URL host.")

    query = parse_qsl(parsed.query, keep_blank_values=True)

    if not any(key == "user_id" for key, value in query):
        query.append(("user_id", USER_ID))

    return urlunsplit((
        "https",
        "api.sensorbio.com",
        parsed.path,
        urlencode(query),
        ""
    ))


def get_biometrics():
    if not API_KEY or not USER_ID:
        print("ERROR: API key or user ID is missing from .env.")
        return None

    try:
        timestamp = int(LAST_TIMESTAMP)
    except ValueError:
        print("ERROR: SENSORBIO_LAST_TIMESTAMP must be an integer.")
        return None

    headers = {
        "Authorization": f"APIKey {API_KEY}",
        "Accept": "application/json"
    }

    params = {
        "limit": PAGE_LIMIT,
        "last-timestamp": timestamp,
        "user_id": USER_ID
    }

    all_records = []
    current_url = BASE_URL
    page_number = 0

    print("Connecting to Sensor Bio...")

    try:
        with httpx.Client(http2=True, timeout=30) as client:

            while current_url:
                page_number += 1

                if page_number > MAX_PAGES:
                    print("ERROR: Maximum page limit reached.")
                    return None

                print(f"\nRetrieving page {page_number}...")

                if page_number == 1:
                    response = client.get(
                        current_url,
                        headers=headers,
                        params=params
                    )
                else:
                    response = client.get(
                        current_url,
                        headers=headers
                    )

                print(
                    f"HTTP {response.status_code} | "
                    f"{response.http_version}"
                )

                if response.status_code == 204 or not response.content:
                    break

                if not response.is_success:
                    print("API ERROR:")
                    print(response.text)
                    return None

                try:
                    payload = response.json()
                except ValueError:
                    print("ERROR: Invalid JSON response.")
                    return None

                if isinstance(payload, list):
                    records = payload
                    next_url = None
                elif isinstance(payload, dict):
                    records = payload.get("data", [])
                    next_url = payload.get("links", {}).get("next")
                else:
                    print("ERROR: Unexpected API response format.")
                    return None

                if not isinstance(records, list):
                    print("ERROR: Unexpected biometric data format.")
                    return None

                all_records.extend(records)

                print(f"Records on this page: {len(records)}")
                print(f"Total records: {len(all_records)}")

                current_url = (
                    get_next_page_url(next_url) if next_url else None
                )

        unique_records = {}

        for record in all_records:
            if isinstance(record, dict):
                key = record.get("timestamp")
                if key is not None:
                    unique_records[key] = record

        final_records = sorted(
            unique_records.values(),
            key=lambda record: int(record["timestamp"])
        )

        print("\nSensor Bio retrieval completed.")
        print(f"Pages retrieved: {page_number}")
        print(f"Total unique records: {len(final_records)}")

        return {
            "data": final_records,
            "links": {"next": None}
        }

    except httpx.TimeoutException:
        print("ERROR: Request timed out.")
        return None
    except httpx.RequestError as error:
        print(f"CONNECTION ERROR: {error}")
        return None
    except ValueError as error:
        print(f"ERROR: {error}")
        return None


if __name__ == "__main__":
    data = get_biometrics()

    if data is not None:
        print("\nSuccessfully retrieved all available biometric records.")
    else:
        print("\nUnable to retrieve biometric data.")
