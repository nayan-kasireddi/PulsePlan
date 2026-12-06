import json
import logging
import os
import secrets
from pathlib import Path

from fastapi import FastAPI, HTTPException, Depends, Header
from pydantic import BaseModel, Field
from google import genai

from readiness_engine import calculate_readiness_from_data
import ml_model
import advisor

# Shows in Render -> Logs alongside uvicorn's own messages.
logger = logging.getLogger("uvicorn.error")

# gemini-2.5-flash-lite is no longer offered to new Google projects (404 NOT_FOUND).
# Override with the GEMINI_MODEL environment variable on Render if needed.
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"


def gemini_model():
    return os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL


app = FastAPI(
    title="Green Light API",
    description="Wearable biometric intelligence backend",
    version="1.2.0"
)


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class ModelFeature(BaseModel):
    name: str
    value: float | None = None
    unit: str
    lookback: str
    missing: bool


class HistoryExample(BaseModel):
    date: str
    features: list[ModelFeature]
    label: float = Field(ge=0, le=10)
    label_source: str = "participant"


class ModelRequest(BaseModel):
    schema_version: str
    assessed_at: str
    assessment_date: str
    time_zone: str
    participant_id: str
    prediction_target: str
    features: list[ModelFeature]
    # schema 0.2: the person's own past check-ins, used to personalise the model
    history: list[HistoryExample] = Field(default_factory=list, max_length=400)


class ActivityAdviceRequest(BaseModel):
    participant_id: str
    assessment_date: str
    activity: dict
    readiness: dict | None = None
    band: dict = Field(default_factory=dict)
    survey: dict = Field(default_factory=dict)
    sleep_plan: dict = Field(default_factory=dict)
    # Workouts that end before this one starts (heart rate stays up for a while after them)
    earlier_today: list[dict] = Field(default_factory=list, max_length=20)
    explain: bool = True


class ReadinessCalculationRequest(BaseModel):
    daily_data: list[dict]
    baseline_data: dict


class ReadinessInterpretationRequest(BaseModel):
    daily_data: list[dict]
    baseline_data: dict
    activity: str = Field(min_length=1, max_length=120)
    duration_minutes: int = Field(gt=0, le=1440)


# --------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------

def verify_model_token(
    authorization: str | None = Header(default=None)
):
    expected_token = os.getenv("READINESS_MODEL_TOKEN")

    if not expected_token:
        raise HTTPException(
            status_code=503,
            detail="Authentication is not configured."
        )

    scheme, separator, supplied_token = (
        authorization or ""
    ).partition(" ")

    if (
        not separator
        or scheme.lower() != "bearer"
        or not secrets.compare_digest(
            supplied_token,
            expected_token
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing bearer token."
        )


# --------------------------------------------------
# FILE MANAGEMENT
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent


def load_json(filename):
    path = BASE_DIR / filename

    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"{filename} has not been generated yet."
        )

    try:
        with open(path, "r") as file:
            return json.load(file)

    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail=f"{filename} contains invalid JSON."
        )


# --------------------------------------------------
# GEMINI AI INTERPRETATION
# --------------------------------------------------

def gemini_text(prompt):
    """Ask Gemini for text. Raises HTTPException(503/502) when unavailable."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Gemini API key is not configured.")
    try:
        # Keep a reference to the client: an inline genai.Client() is garbage-collected and closes
        # its HTTP connection before the request is sent ("client has been closed").
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(model=gemini_model(), contents=prompt)
        if not response.text:
            raise ValueError("Gemini returned an empty response.")
        return response.text.strip()
    except HTTPException:
        raise
    except Exception as error:
        logger.error("Gemini call failed: %s: %s", type(error).__name__, error)
        raise HTTPException(status_code=502, detail="Gemini interpretation is temporarily unavailable.")


def generate_gemini_interpretation(
    readiness_result,
    activity,
    duration_minutes,
    verdict,
    reason
):

    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    model = gemini_model()

    client = genai.Client(api_key=api_key)

    prompt = f"""
You are Green Light, a personalized wearable-data
wellness assistant.

The user wants to perform the following activity:

Activity: {activity}
Duration: {duration_minutes} minutes

PERSONALIZED READINESS RESULTS:
{json.dumps(readiness_result)}

OFFICIAL GREEN LIGHT VERDICT:
{verdict}

OFFICIAL REASON:
{reason}

Your responsibilities:

1. Explain why the user received this verdict.
2. Explain relevant biometric changes compared with
   their personal baseline.
3. Provide practical recommendations.
4. Suggest recovery actions after the activity.

STRICT RULES:

- The official verdict is final. Never change it.
- Never invent missing biometric measurements.
- Only talk about the measurements in the readiness results above
  (heart rate, HRV, respiratory rate, SpO2). No sleep, recovery-score
  or training-load data was provided: never say the user is rested,
  recovered, tired or fatigued, and never guess about their sleep.
- A metric marked "insufficient_data" was not measured: say it is
  missing, do not describe it.
- "percentage_change" values are percentages: always write them with
  a % sign (for example "+3.2%"). Write units: bpm for heart rate,
  ms for HRV, breaths per minute, % for SpO2.
- Never diagnose medical conditions.
- Never claim someone is safe to drive.
- Do not present estimates as medical facts.
- If data is insufficient, clearly explain that.
- Keep the response concise and understandable.
- Do not recommend pushing through concerning symptoms.

Return a short, readable response with:
WHY THIS VERDICT
WHAT TO DO
RECOVERY RECOMMENDATION
"""

    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt
        )

        if not response.text:
            raise ValueError("Gemini returned an empty response.")

        return response.text

    except HTTPException:
        raise

    except Exception as error:
        # Log Google's actual reason (bad key, unknown model, quota...). It never contains the key.
        logger.error("Gemini call failed: %s: %s", type(error).__name__, error)
        raise HTTPException(
            status_code=502,
            detail="Gemini interpretation is temporarily unavailable."
        )


# --------------------------------------------------
# HOME AND HEALTH
# --------------------------------------------------

@app.get("/")
def home():
    return {
        "name": "Green Light API",
        "status": "running",
        "version": "1.2.0"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


# --------------------------------------------------
# EXISTING MODEL ENDPOINT
# --------------------------------------------------

@app.post("/predict")
def predict_readiness(
    payload: ModelRequest,
    _: None = Depends(verify_model_token)
):

    if payload.schema_version not in {"0.1-proposed", "0.2"}:
        raise HTTPException(
            status_code=422,
            detail="Unsupported model schema version."
        )

    result = ml_model.predict(
        payload.features,
        [h.model_dump() for h in payload.history]
    )

    return {
        "schema_version": payload.schema_version,
        "status": result["status"],
        "predicted_readiness": result.get("predicted_readiness"),
        "model_version": ml_model.MODEL_VERSION,
        "prediction_target": payload.prediction_target,
        "assessed_at": payload.assessed_at,
        "is_fixture": False,
        "evaluation": result.get("evaluation"),
        "message": result.get("message", ""),
        "stage": result.get("stage"),
        "labels_used": result.get("labels_used", 0),
        "label_source": result.get("label_source"),
        "drivers": result.get("drivers", []),
    }


# --------------------------------------------------
# ACTIVITY ADVICE (verdict + rested/recovered + Gemini explanation)
# --------------------------------------------------

@app.post("/activity/advise")
def activity_advise(
    payload: ActivityAdviceRequest,
    _: None = Depends(verify_model_token)
):
    data = payload.model_dump()
    result = advisor.advise(data)
    explanation, explanation_error = None, None
    if payload.explain:
        try:
            explanation = gemini_text(advisor.explanation_prompt(data, result))
        except HTTPException as error:
            explanation_error = error.detail  # the verdict still stands without the AI text
    return {
        **result,
        "explanation": explanation,
        "explanation_error": explanation_error,
        "model": gemini_model() if explanation else None,
        "disclaimer": "Experimental wellness guidance. Not medical advice or a safety check.",
    }


# --------------------------------------------------
# EXISTING READINESS CALCULATION
# --------------------------------------------------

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
        raise HTTPException(
            status_code=422,
            detail=str(error)
        )


# --------------------------------------------------
# NEW GEMINI-POWERED READINESS ENDPOINT
# --------------------------------------------------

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

        # Determine official verdict using fixed rules.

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

        # This prototype cannot establish driving safety.
        activity_name = payload.activity.strip().lower()

        if activity_name in {
            "driving",
            "drive",
            "driving home"
        }:
            verdict = "WAIT"
            reason = (
                "This prototype cannot establish driving safety. "
                "If sleepy or impaired, do not drive; arrange another ride."
            )

        # Ask Gemini to explain the predetermined verdict.

        interpretation = generate_gemini_interpretation(
            readiness_result=result,
            activity=payload.activity,
            duration_minutes=payload.duration_minutes,
            verdict=verdict,
            reason=reason
        )

        return {
            "activity": payload.activity,
            "duration_minutes": payload.duration_minutes,
            "readiness_score": score,
            "verdict": verdict,
            "reason": reason,
            "ai_interpretation": interpretation,
            "model": gemini_model(),
            "disclaimer": (
                "Experimental wellness estimate. "
                "Not medical advice or a safety certification."
            )
        }

    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(
            status_code=422,
            detail=str(error)
        )


# --------------------------------------------------
# EXISTING BIOMETRIC ENDPOINTS
# --------------------------------------------------

@app.get(
    "/biometrics/latest",
    dependencies=[Depends(verify_model_token)]
)
def latest_biometrics():

    records = load_json("normalized_biometrics.json")

    if isinstance(records, dict):
        records = records.get("data", [])

    if not records:
        raise HTTPException(
            status_code=404,
            detail="No biometric records found."
        )

    return records[-1]


@app.get(
    "/biometrics/daily",
    dependencies=[Depends(verify_model_token)]
)
def daily_biometrics():
    return load_json("daily_biometrics.json")


@app.get(
    "/baselines",
    dependencies=[Depends(verify_model_token)]
)
def baselines():
    return load_json("baselines.json")


@app.get(
    "/readiness",
    dependencies=[Depends(verify_model_token)]
)
def readiness():
    return load_json("readiness_result.json")


@app.get(
    "/readiness/history",
    dependencies=[Depends(verify_model_token)]
)
def readiness_history():

    return {
        "daily_data": load_json("daily_biometrics.json"),
        "baselines": load_json("baselines.json"),
        "latest_readiness": load_json("readiness_result.json")
    }
