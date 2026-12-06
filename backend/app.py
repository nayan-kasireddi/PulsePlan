import json
import os
import secrets
from pathlib import Path

from fastapi import FastAPI, HTTPException, Depends, Header
from pydantic import BaseModel
from readiness_engine import calculate_readiness_from_data

app = FastAPI(
    title="Green Light API",
    description="Wearable biometric intelligence backend",
    version="1.0.0"
)


class ModelFeature(BaseModel):
    name: str
    value: float | None = None
    unit: str
    lookback: str
    missing: bool


class ModelRequest(BaseModel):
    schema_version: str
    assessed_at: str
    assessment_date: str
    time_zone: str
    participant_id: str
    prediction_target: str
    features: list[ModelFeature]



class ReadinessCalculationRequest(BaseModel):
    daily_data: list[dict]
    baseline_data: dict
class ReadinessInterpretationRequest(BaseModel):
    daily_data: list[dict]
    baseline_data: dict
    activity: str
    duration_minutes: int


def verify_model_token(authorization: str | None = Header(default=None)):
    expected_token = os.getenv("READINESS_MODEL_TOKEN")

    if not expected_token:
        raise HTTPException(status_code=503, detail="Authentication is not configured.")

    scheme, separator, supplied_token = (authorization or "").partition(" ")

    if (
        not separator
        or scheme.lower() != "bearer"
        or not secrets.compare_digest(supplied_token, expected_token)
    ):
        raise HTTPException(status_code=401, detail="Invalid or missing bearer token.")


BASE_DIR = Path(__file__).resolve().parent


def load_json(filename):
    path = BASE_DIR / filename

    if not path.exists():
        raise HTTPException(status_code=404, detail=f"{filename} has not been generated yet.")

    try:
        with open(path, "r") as file:
            return json.load(file)
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail=f"{filename} contains invalid JSON.")

def generate_gemini_interpretation(readiness_result, activity, duration_minutes, verdict):
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    client = genai.Client(api_key=api_key)

    prompt = f"""
    You are Green Light, a wearable-data wellness assistant.

    Interpret the following results:

    Activity: {activity}
    Duration: {duration_minutes} minutes
    Readiness results: {json.dumps(readiness_result)}
    Official verdict: {verdict}

    Explain:
    1. Why the user received this verdict.
    2. Which biometric measurements influenced the result.
    3. How the user could modify or recover from the activity.

    Rules:
    - Never change the official verdict.
    - Never invent missing biometric information.
    - Do not diagnose medical conditions.
    - Never claim someone is safe to drive.
    - Keep the response concise and practical.
    """

    try:
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config={
                "temperature": 0.2,
                "max_output_tokens": 400
            }
        )

        return response.text

    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Gemini interpretation is temporarily unavailable."
        )
@app.get("/")
def home():
    return {
        "name": "Green Light API",
        "status": "running",
        "version": "1.0.0"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/predict")
def predict_readiness(
    payload: ModelRequest,
    _: None = Depends(verify_model_token)
):
    if payload.schema_version != "0.1-proposed":
        raise HTTPException(status_code=422, detail="Unsupported model schema version.")

    return {
        "schema_version": "0.1-proposed",
        "status": "model_pending",
        "predicted_readiness": None,
        "model_version": "green-light-v1",
        "prediction_target": payload.prediction_target,
        "assessed_at": payload.assessed_at,
        "is_fixture": False,
        "evaluation": None,
        "message": "Green Light received the request, but a trained readiness model is not deployed yet."
    }



@app.post("/readiness/calculate")
def calculate_readiness_endpoint(
    payload: ReadinessCalculationRequest,
    _: None = Depends(verify_model_token)
):
    try:
        return calculate_readiness_from_data(
            payload.daily_data,
            payload.baseline_data
        )
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=422, detail=str(error))

@app.post("/readiness/interpret")
def interpret_readiness(
    payload: ReadinessInterpretationRequest,
    _: None = Depends(verify_model_token)
):
    try:
        result = calculate_readiness_from_data(
            payload.daily_data,
            payload.baseline_data
        )

        score = result.get("score")

        if score is None:
            verdict = "WAIT"
            reason = "Insufficient biometric data."
        elif score >= 75:
            verdict = "GO"
            reason = "Readiness score is within the prototype GO range."
        elif score >= 45:
            verdict = "MODIFY"
            reason = "Readiness score suggests reducing activity intensity."
        else:
            verdict = "WAIT"
            reason = "Readiness score is below the prototype threshold."

        interpretation = generate_gemini_interpretation(
            result,
            payload.activity,
            payload.duration_minutes,
            verdict
        )

        return {
            "activity": payload.activity,
            "duration_minutes": payload.duration_minutes,
            "readiness_score": score,
            "verdict": verdict,
            "reason": reason,
            "ai_interpretation": interpretation,
            "disclaimer": "Experimental wellness estimate, not medical advice."
        }

    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=422, detail=str(error))
@app.get("/biometrics/latest", dependencies=[Depends(verify_model_token)])
def latest_biometrics():
    records = load_json("normalized_biometrics.json")

    if isinstance(records, dict):
        records = records.get("data", [])

    if not records:
        raise HTTPException(status_code=404, detail="No biometric records found.")

    return records[-1]


@app.get("/biometrics/daily", dependencies=[Depends(verify_model_token)])
def daily_biometrics():
    return load_json("daily_biometrics.json")


@app.get("/baselines", dependencies=[Depends(verify_model_token)])
def baselines():
    return load_json("baselines.json")


@app.get("/readiness", dependencies=[Depends(verify_model_token)])
def readiness():
    return load_json("readiness_result.json")


@app.get("/readiness/history", dependencies=[Depends(verify_model_token)])
def readiness_history():
    return {
        "daily_data": load_json("daily_biometrics.json"),
        "baselines": load_json("baselines.json"),
        "latest_readiness": load_json("readiness_result.json")
    }
