"""
Activity advice: should this person do this activity today? -> "yes" | "caution" | "no".

The verdict comes from fixed, explainable rules over separate signals that are each shown:
  - Rested?    last night's sleep vs their target, morning sleepiness
  - Recovered? Sensor Bio recovery score, HRV / resting HR vs their own 7-day usual, soreness
  - Readiness  today's check-in if they gave one, else the learned model's prediction
  - Heart      resting heart rate vs their usual, and hard workouts earlier today (heart rate
               stays up for a while after a run or a lift)
  - Demand     activity intensity and length, and how close it ends to bedtime
Every reason has a short phrase ("short") so the app can list why it's OK and why not.
Gemini only explains the decision in plain words; it never changes it.
"""

INTENSITY_ORDER = ["light", "moderate", "vigorous"]

# Session length (minutes) per intensity: (caution above, not recommended above, sensible length).
# Planning heuristics for one session, not medical limits.
LENGTH_LIMITS = {"vigorous": (90, 150, 60), "moderate": (150, 240, 90), "light": (240, 360, 120)}


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _hm(mins):
    mins = int(round(mins))
    return f"{mins} min" if mins < 60 else f"{mins // 60} h {mins % 60:02d} min"


def rested_status(band, survey_today):
    asleep = _num(band.get("asleep_minutes_last_night"))
    target = _num(band.get("sleep_target_minutes")) or 480
    sleepiness = _num((survey_today or {}).get("sleepiness"))
    if asleep is None and sleepiness is None:
        return {"status": "unknown", "text": "No sleep data from last night.", "short": "No sleep data"}
    if asleep is None:
        level = 2 if sleepiness <= 4 else 1 if sleepiness <= 6 else 0
        text = f"You rated sleepiness {sleepiness:.0f}/10 (no band sleep data)."
        short = f"{'Not feeling' if level == 2 else 'Feeling'} sleepy ({sleepiness:.0f}/10)"
    else:
        short = target - asleep
        level = 2 if short <= 30 else 1 if short <= 90 else 0
        text = f"Slept {_hm(asleep)} vs your {_hm(target)} target"
        text += f" ({band['sleep_note']})." if isinstance(band.get("sleep_note"), str) else "."
        if sleepiness is not None and sleepiness >= 7:
            level = max(0, level - 1)
            text += f" You feel sleepy ({sleepiness:.0f}/10)."
        short = ["Short on sleep", "A little short on sleep", "Slept enough"][level] + f": {_hm(asleep)} of {_hm(target)}"
        if sleepiness is not None and sleepiness >= 7:
            short += f", feeling sleepy ({sleepiness:.0f}/10)"
    return {"status": ["not_rested", "somewhat", "rested"][level], "text": text, "short": short}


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
        return {"status": "unknown", "text": "No recovery data yet.", "short": "No recovery data"}
    note = f" ({band['recovery_note']})" if isinstance(band.get("recovery_note"), str) and rec is not None else ""
    nums = [p.replace(" vs usual", "").replace("resting HR", "resting heart rate") for p in parts if not p.startswith("Recovery")][:2] or parts[:1]
    short = ["Body hasn't recovered", "Partly recovered", "Body has recovered"][level] + f" ({', '.join(nums)})"
    return {"status": ["not_recovered", "somewhat", "recovered"][level], "text": ", ".join(parts) + note + ".", "short": short}


def readiness_signal(readiness, survey_today):
    said = _num((survey_today or {}).get("exercise_readiness"))
    if said is not None:
        return said, "check-in", f"You said {said:.0f}/10 ready this morning.", f"You said {said:.0f}/10 ready"
    pred = _num((readiness or {}).get("predicted"))
    if pred is not None:
        n = (readiness or {}).get("labels_used") or 0
        kind = "synthetic demo check-ins" if (readiness or {}).get("label_source") == "synthetic" else "your check-ins"
        how = f"learned from {n} {kind}" if n else "starter estimate, learns from your check-ins"
        return pred, "model", f"Model predicts {pred:.1f}/10 readiness ({how}).", f"Model expects {pred:.1f}/10 readiness"
    return None, None, "No readiness estimate yet.", "No readiness estimate"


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
    r, r_src, r_text, r_short = readiness_signal(payload.get("readiness"), today)

    reasons, weak = [], 0.0
    tone = {"rested": "good", "recovered": "good", "somewhat": "warn", "not_rested": "bad", "not_recovered": "bad", "unknown": "neutral"}
    reasons.append({"text": rested["text"], "short": rested["short"], "tone": tone[rested["status"]], "source": "band"})
    weak += {"not_rested": 1.0, "somewhat": 0.5}.get(rested["status"], 0.0)
    if exercise:  # recovery is about the body; it doesn't decide studying or relaxing
        reasons.append({"text": recovered["text"], "short": recovered["short"], "tone": tone[recovered["status"]], "source": "band"})
        weak += {"not_recovered": 1.0, "somewhat": 0.5}.get(recovered["status"], 0.0)
    if r is not None:
        reasons.append({"text": r_text, "short": r_short, "tone": "good" if r >= 7 else "warn" if r >= 5 else "bad", "source": r_src})
        weak += 1.0 if r < 5 else 0.5 if r < 6.5 else 0.0
    stress = _num((today or {}).get("stress"))
    if stress is not None and stress >= 8:
        reasons.append({"text": f"High stress today ({stress:.0f}/10).", "short": f"High stress ({stress:.0f}/10)", "tone": "warn", "source": "check-in"})
        weak += 0.5
    soreness = _num((today or {}).get("soreness"))
    energy = _num((survey.get("yesterday_evening") or {}).get("energy"))
    if energy is not None and energy <= 3:
        reasons.append({"text": f"Low energy last night ({energy:.0f}/10).", "short": f"Low energy last night ({energy:.0f}/10)", "tone": "warn", "source": "check-in"})
        weak += 0.5
    before_wind = _num(act.get("minutes_before_winddown"))

    # Heart. Resting heart rate vs their own usual (clearly up = still under strain), and hard
    # workouts earlier today: heart rate stays up for a while after a run or a lift.
    rhr, rhr_b = _num(band.get("resting_hr")), _num(band.get("resting_hr_baseline"))
    rhr_dev = (rhr - rhr_b) / rhr_b * 100 if rhr is not None and rhr_b else None
    if exercise and rhr_dev is not None:
        if rhr_dev >= 5:
            reasons.append({"text": f"Resting heart rate {rhr:.0f} bpm vs your usual {rhr_b:.0f} ({rhr_dev:+.0f}%): your body is still working to recover.",
                            "short": f"Resting heart rate up {rhr_dev:.0f}% ({rhr:.0f} vs your usual {rhr_b:.0f} bpm)", "tone": "bad" if rhr_dev >= 10 else "warn", "source": "heart"})
            if rhr_dev >= 10:
                weak += 0.5  # clearly up: counts on top of "recovered"
        elif rhr_dev <= 3:
            reasons.append({"text": f"Resting heart rate {rhr:.0f} bpm, at or below your usual {rhr_b:.0f}.",
                            "short": f"Resting heart rate normal ({rhr:.0f} bpm)", "tone": "good", "source": "heart"})
    earlier = None  # (weight, kind, activity, gap)
    for e in payload.get("earlier_today") or []:
        if not isinstance(e, dict) or not e.get("exercise") or e.get("intensity") not in ("moderate", "vigorous"):
            continue
        gap = _num(e.get("minutes_before_start"))
        if gap is None or gap < 0:
            continue
        both = e.get("intensity") == "vigorous" and intensity == "vigorous"
        w_kind = (1.0 if both else 0.5, "close") if gap < 120 else (0.5, "second") if both else None
        if w_kind and (earlier is None or w_kind[0] > earlier[0]):
            earlier = (w_kind[0], w_kind[1], e, gap)
    heart_w = 0.0  # applies to moderate / vigorous options only
    if earlier and exercise:
        w_, kind, e, gap = earlier
        name = str(e.get("title") or "your workout")[:40].lower()
        dur = _hm(_num(e.get("duration_minutes")) or 0)
        if kind == "close":
            text = f"Your heart rate is likely still up from your {name} ({dur}), which ends {gap:.0f} min before this. Leave about 2 h between hard sessions."
            short = f"Heart rate still up from your {name} ({gap:.0f} min before)"
        else:
            text = f"This would be your second hard session today, after your {name} ({dur})."
            short = "Second hard session today"
        if intensity != "light":
            reasons.append({"text": text, "short": short, "tone": "bad" if w_ >= 1 else "warn", "source": "heart"})
        heart_w = w_
    if exercise and intensity == "light":
        reasons.append({"text": "Light activity like a walk is easy on your body and can help you recover.", "short": "Light and easy on your body", "tone": "good", "source": "plan"})
    elif exercise and intensity == "moderate" and duration <= 30:
        reasons.append({"text": f"A short session ({_hm(duration)}) at an easy pace keeps the load low.", "short": f"Short and easy ({_hm(duration)})", "tone": "good", "source": "plan"})

    def decide(level, mins):
        w = weak + (0.5 if mins >= 90 and level != "light" else 0.0) + (heart_w if level != "light" else 0.0)
        if not exercise:
            v = "caution" if w >= 3 else "yes"
        elif level == "light":
            v = "caution" if w >= 4 else "yes"  # an easy walk is fine on most days, even short on sleep
        elif level == "moderate":
            v = "no" if w >= 4 else "caution" if w >= 1 else "yes"
        else:
            v = "no" if w >= 2 else "caution" if w >= 0.5 else "yes"
        if exercise:
            long_at, too_long_at, _ = LENGTH_LIMITS[level]
            if mins > too_long_at:
                v = "no"
            elif mins > long_at and v == "yes":
                v = "caution"
        if exercise and soreness is not None and soreness >= 8 and level != "light":
            v = "no"
        if level == "vigorous" and before_wind is not None and before_wind < 90 and v == "yes":
            v = "caution"
        return v

    verdict = decide(intensity, duration)
    long_at, too_long_at, sensible = LENGTH_LIMITS[intensity]
    too_long = exercise and duration > too_long_at
    if too_long:
        reasons.insert(0, {"text": f"{_hm(duration)} of {intensity} exercise in one session is more than anyone can recover from by tomorrow, and well past a healthy session length.",
                           "short": f"{_hm(duration)} is too long for one session", "tone": "bad", "source": "plan"})
    elif exercise and duration > long_at:
        reasons.insert(0, {"text": f"{_hm(duration)} is a long {intensity} session, so it needs extra recovery.", "short": f"Long {intensity} session ({_hm(duration)})", "tone": "warn", "source": "plan"})
    if exercise and soreness is not None and soreness >= 8 and intensity != "light":
        reasons.append({"text": f"Very sore today ({soreness:.0f}/10).", "short": f"Very sore ({soreness:.0f}/10)", "tone": "bad", "source": "check-in"})
    if intensity == "vigorous" and before_wind is not None and before_wind < 90:
        reasons.append({"text": "It ends close to your wind-down, which can make it harder to fall asleep.", "short": "Ends close to your wind-down", "tone": "warn", "source": "plan"})

    # Instead / easier version: the first option that would get a "yes".
    # Too long -> same workout at a sensible length first; otherwise step down the intensity.
    adjust = None
    if verdict != "yes" and exercise:
        options = []
        if too_long or (duration > long_at):
            options.append((intensity, sensible))
        for level in reversed(INTENSITY_ORDER[:INTENSITY_ORDER.index(intensity)]):
            mins = min(duration, LENGTH_LIMITS[level][2]) if too_long else (max(15, int(round(duration * 0.7 / 5) * 5)) if verdict == "caution" else min(30, duration))
            options.append((level, min(mins, 30) if level == "light" else mins))
        for level, mins in options:
            if decide(level, mins) == "yes":
                if level == intensity:
                    text = f"Same workout, {mins} min: enough to train, short enough to recover by tomorrow. Spread the rest over the week."
                elif level == "light":
                    text = f"Swap it for an easy {mins} min session today, like a walk or mobility."
                else:
                    text = f"Go {level} for {mins} min instead: lower the intensity and keep it shorter."
                adjust = {"intensity": level, "duration_minutes": mins, "text": text}
                break
        if adjust is None:
            adjust = {"intensity": "light", "duration_minutes": min(20, duration), "text": "Rest is the better choice today; at most a short, gentle walk."}

    label = "Not recommended" if too_long else {"yes": "Yes, go for it", "caution": "Maybe, with caution", "no": "Not today"}[verdict]
    return {
        "verdict": verdict,
        "label": label,
        "rested": rested,
        "recovered": recovered,
        "readiness": {"value": r, "source": r_src},
        "reasons": reasons,
        "adjustment": adjust,
        "weak_signals": weak + heart_w,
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
        "reasons_for": [r["text"] for r in result["reasons"] if r["tone"] == "good"],
        "reasons_against": [r["text"] for r in result["reasons"] if r["tone"] in ("warn", "bad")],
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
   any adjustment (the "instead" option), and tonight's bedtime from sleep_plan with its reason.
   If the verdict is "Not recommended", say plainly why (the session length) and recommend the adjustment.
   If reasons_against mentions heart rate, say it in plain words (heart still working hard / still up).

Rules: never change the verdict; use only the numbers given, with units (h, min, ms, bpm, %, /10);
no diagnoses or medical claims; no headings or bullet symbols; second person ("you").
"""
