"""
Activity advice: should this person do this activity today? -> "yes" | "caution" | "no".

The verdict comes from fixed, explainable rules over separate signals that are each shown:
  - Rested?    last night's sleep vs their target, morning sleepiness
  - Recovered? Sensor Bio recovery score, HRV / resting HR vs their own 7-day usual, soreness
  - Readiness  today's check-in if they gave one, else the learned model's prediction
  - Demand     activity intensity and length, and how close it ends to bedtime
Gemini only explains the decision in plain words; it never changes it.
"""

INTENSITY_ORDER = ["light", "moderate", "vigorous"]


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _hm(mins):
    mins = int(round(mins))
    return f"{mins // 60} h {mins % 60:02d} min"


def rested_status(band, survey_today):
    asleep = _num(band.get("asleep_minutes_last_night"))
    target = _num(band.get("sleep_target_minutes")) or 480
    sleepiness = _num((survey_today or {}).get("sleepiness"))
    if asleep is None and sleepiness is None:
        return {"status": "unknown", "text": "No sleep data from last night."}
    if asleep is None:
        level = 2 if sleepiness <= 4 else 1 if sleepiness <= 6 else 0
        text = f"You rated sleepiness {sleepiness:.0f}/10 (no band sleep data)."
    else:
        short = target - asleep
        level = 2 if short <= 30 else 1 if short <= 90 else 0
        text = f"Slept {_hm(asleep)} vs your {_hm(target)} target."
        if sleepiness is not None and sleepiness >= 7:
            level = max(0, level - 1)
            text += f" You feel sleepy ({sleepiness:.0f}/10)."
    return {"status": ["not_rested", "somewhat", "rested"][level], "text": text}


def recovered_status(band, survey_today):
    rec = _num(band.get("recovery_score"))
    hrv, hrv_b = _num(band.get("hrv")), _num(band.get("hrv_baseline"))
    rhr, rhr_b = _num(band.get("resting_hr")), _num(band.get("resting_hr_baseline"))
    soreness = _num((survey_today or {}).get("soreness"))
    parts, level = [], None
    if rec is not None:
        level = 2 if rec >= 67 else 1 if rec >= 50 else 0
        parts.append(f"Recovery {rec:.0f}/100")
    hrv_dev = (hrv - hrv_b) / hrv_b * 100 if hrv is not None and hrv_b else None
    rhr_dev = (rhr - rhr_b) / rhr_b * 100 if rhr is not None and rhr_b else None
    if hrv_dev is not None:
        parts.append(f"HRV {hrv_dev:+.0f}% vs usual")
    if rhr_dev is not None:
        parts.append(f"resting HR {rhr_dev:+.0f}% vs usual")
    off = (hrv_dev is not None and hrv_dev <= -15) or (rhr_dev is not None and rhr_dev >= 7)
    if level is None and (hrv_dev is not None or rhr_dev is not None):
        level = 0 if off and ((hrv_dev or 0) <= -25 or (rhr_dev or 0) >= 12) else 1 if off else 2
    elif level is not None and off:
        level = max(0, level - 1)
    if soreness is not None and soreness >= 7:
        parts.append(f"soreness {soreness:.0f}/10")
        level = max(0, (level if level is not None else 2) - 1)
    if level is None:
        return {"status": "unknown", "text": "No recovery data yet."}
    return {"status": ["not_recovered", "somewhat", "recovered"][level], "text": ", ".join(parts) + "."}


def readiness_signal(readiness, survey_today):
    said = _num((survey_today or {}).get("exercise_readiness"))
    if said is not None:
        return said, "check-in", f"You said {said:.0f}/10 ready this morning."
    pred = _num((readiness or {}).get("predicted"))
    if pred is not None:
        n = (readiness or {}).get("labels_used") or 0
        how = f"learned from {n} check-ins" if n else "starter estimate"
        return pred, "model", f"Model predicts {pred:.1f}/10 readiness ({how})."
    return None, None, "No readiness estimate yet."


def advise(payload):
    act = payload.get("activity") or {}
    band = payload.get("band") or {}
    survey = payload.get("survey") or {}
    today = survey.get("today") or None
    intensity = act.get("intensity") if act.get("intensity") in INTENSITY_ORDER else "moderate"
    duration = int(_num(act.get("duration_minutes")) or 30)
    exercise = bool(act.get("exercise", intensity != "light"))

    rested = rested_status(band, today)
    recovered = recovered_status(band, today)
    r, r_src, r_text = readiness_signal(payload.get("readiness"), today)

    reasons, weak = [], 0.0
    tone = {"rested": "good", "recovered": "good", "somewhat": "warn", "not_rested": "bad", "not_recovered": "bad", "unknown": "neutral"}
    reasons.append({"text": rested["text"], "tone": tone[rested["status"]], "source": "band"})
    reasons.append({"text": recovered["text"], "tone": tone[recovered["status"]], "source": "band"})
    weak += {"not_rested": 1.0, "somewhat": 0.5}.get(rested["status"], 0.0)
    weak += {"not_recovered": 1.0, "somewhat": 0.5}.get(recovered["status"], 0.0)
    if r is not None:
        reasons.append({"text": r_text, "tone": "good" if r >= 7 else "warn" if r >= 5 else "bad", "source": r_src})
        weak += 1.0 if r < 5 else 0.5 if r < 6.5 else 0.0
    stress = _num((today or {}).get("stress"))
    if stress is not None and stress >= 8:
        reasons.append({"text": f"High stress today ({stress:.0f}/10).", "tone": "warn", "source": "check-in"})
        weak += 0.5
    soreness = _num((today or {}).get("soreness"))
    energy = _num((survey.get("yesterday_evening") or {}).get("energy"))
    if energy is not None and energy <= 3:
        reasons.append({"text": f"Low energy last night ({energy:.0f}/10).", "tone": "warn", "source": "check-in"})
        weak += 0.5
    if duration >= 90 and intensity != "light":
        weak += 0.5

    # Timing: hard sessions that end close to bedtime.
    before_wind = _num(act.get("minutes_before_winddown"))
    timing_warn = intensity == "vigorous" and before_wind is not None and before_wind < 90

    if not exercise or intensity == "light":
        verdict = "caution" if weak >= 3 else "yes"
    elif intensity == "moderate":
        verdict = "no" if weak >= 2.5 else "caution" if weak >= 1 else "yes"
    else:
        verdict = "no" if weak >= 2 else "caution" if weak >= 0.5 else "yes"
    if exercise and soreness is not None and soreness >= 8 and intensity != "light":
        verdict = "no"
        reasons.append({"text": f"Very sore today ({soreness:.0f}/10).", "tone": "bad", "source": "check-in"})
    if timing_warn and verdict == "yes":
        verdict = "caution"
    if timing_warn:
        reasons.append({"text": "It ends close to your wind-down, which can make it harder to fall asleep.", "tone": "warn", "source": "plan"})

    adjust = None
    if verdict == "caution" and exercise and intensity != "light":
        adjust = {
            "intensity": INTENSITY_ORDER[INTENSITY_ORDER.index(intensity) - 1],
            "duration_minutes": max(15, int(round(duration * 0.7 / 5) * 5)),
            "text": "Keep it easier: lower the intensity and shorten it a little.",
        }
    elif verdict == "no" and exercise:
        adjust = {"intensity": "light", "duration_minutes": min(30, duration), "text": "Swap it for an easy walk or mobility session today."}

    label = {"yes": "Yes, go for it", "caution": "Maybe, with caution", "no": "Not today"}[verdict]
    return {
        "verdict": verdict,
        "label": label,
        "rested": rested,
        "recovered": recovered,
        "readiness": {"value": r, "source": r_src},
        "reasons": reasons,
        "adjustment": adjust,
        "weak_signals": weak,
    }


def explanation_prompt(payload, result):
    import json

    act = payload.get("activity") or {}
    plan = payload.get("sleep_plan") or {}
    facts = {
        "activity": act,
        "verdict": result["label"],
        "rested": result["rested"],
        "recovered": result["recovered"],
        "readiness": result["readiness"],
        "reasons": [r["text"] for r in result["reasons"]],
        "adjustment": result["adjustment"],
        "suggested_time": act.get("start_local"),
        "sleep_plan": plan,
    }
    return f"""
You are Green Light, a friendly coach inside a planner app. Explain this decision to the user
in plain, encouraging words. Facts (JSON): {json.dumps(facts)}

Write at most 110 words, in this order:
1. One sentence: the verdict ("{result['label']}") for {act.get('title', 'the activity')}.
2. Say clearly whether they look rested and whether they look recovered, using ONLY the
   "rested" and "recovered" facts (status + numbers). If a status is "unknown", say that data is missing.
3. What to do: the suggested time{(' (' + act.get('start_local') + ')') if act.get('start_local') else ''},
   any adjustment, and tonight's bedtime from sleep_plan with its reason.

Rules: never change the verdict; use only the numbers given, with units (h, min, ms, bpm, %, /10);
no diagnoses or medical claims; no headings or bullet symbols; second person ("you").
"""
