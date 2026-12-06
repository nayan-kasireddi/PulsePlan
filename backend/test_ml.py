"""Run: python test_ml.py  (plain asserts, no extra dependencies)."""
import random

import advisor
import ml_model


def feats(**kw):
    names = ["sensorbio_recovery_score", "sensorbio_sleep_score", "hrv_rmssd", "hrv_rmssd_prior7_mean",
             "resting_hr", "resting_hr_prior7_mean", "asleep_minutes", "steps_prev_day",
             "evening_energy_prev", "vigorous_minutes_prev"]
    return [{"name": n, "value": kw.get(n), "unit": "", "lookback": "", "missing": kw.get(n) is None} for n in names]


def test_starter_and_missing():
    r = ml_model.predict(feats(), [])
    assert r["status"] == "insufficient_data", r
    good = ml_model.predict(feats(sensorbio_recovery_score=85, asleep_minutes=480), [])
    bad = ml_model.predict(feats(sensorbio_recovery_score=35, asleep_minutes=330), [])
    assert good["stage"] == "starter" and good["labels_used"] == 0
    assert good["predicted_readiness"] > bad["predicted_readiness"], (good, bad)
    assert 0 <= bad["predicted_readiness"] <= 10


def test_learns_from_checkins():
    # A person whose readiness depends mostly on sleep, much less on recovery than the prior assumes.
    rnd = random.Random(7)
    hist = []
    for i in range(20):
        sleep = rnd.randint(300, 540)
        rec = rnd.randint(40, 90)
        label = max(0, min(10, 2 + (sleep - 300) / 30 + rnd.uniform(-0.5, 0.5)))
        hist.append({"date": f"d{i}", "features": feats(sensorbio_recovery_score=rec, asleep_minutes=sleep), "label": round(label), "label_source": "participant"})
    r = ml_model.predict(feats(sensorbio_recovery_score=60, asleep_minutes=520), hist)
    assert r["stage"] == "personal" and r["labels_used"] == 20
    ev = r["evaluation"]
    assert ev and ev["value"] < ev["baseline_mae"], ev  # learned model beats "your average"
    assert r["predicted_readiness"] >= 8, r  # long sleep -> high readiness for this person
    assert r["drivers"][0]["feature"] == "sleep_hours", r["drivers"]


def test_learning_stage_and_bad_labels():
    hist = [{"date": "a", "features": feats(sensorbio_recovery_score=70), "label": 6},
            {"date": "b", "features": feats(), "label": 6},          # no features: skipped
            {"date": "c", "features": feats(sensorbio_recovery_score=70), "label": 42}]  # out of range: skipped
    r = ml_model.predict(feats(sensorbio_recovery_score=70), hist)
    assert r["stage"] == "learning" and r["labels_used"] == 1 and r["evaluation"] is None


def advice(intensity="vigorous", **band):
    base = {"sleep_target_minutes": 480}
    base.update(band)
    return advisor.advise({"activity": {"title": "Run", "intensity": intensity, "duration_minutes": 45, "exercise": True},
                           "band": base, "readiness": {"predicted": band.pop("pred", None)}, "survey": {}})


def test_verdicts():
    fresh = advice(asleep_minutes_last_night=475, recovery_score=80, hrv=60, hrv_baseline=58)
    assert fresh["verdict"] == "yes" and fresh["rested"]["status"] == "rested" and fresh["recovered"]["status"] == "recovered", fresh
    tired = advice(asleep_minutes_last_night=300, recovery_score=40)
    assert tired["verdict"] == "no" and tired["adjustment"]["intensity"] == "light", tired
    meh = advice(asleep_minutes_last_night=420, recovery_score=72)
    assert meh["verdict"] == "caution" and meh["adjustment"]["intensity"] == "moderate", meh
    # Taking the easier version gets a yes, so it never keeps stepping down.
    easier = advisor.advise({"activity": {"title": "Run", "intensity": "moderate", "duration_minutes": meh["adjustment"]["duration_minutes"], "exercise": True},
                             "band": {"sleep_target_minutes": 480, "asleep_minutes_last_night": 420, "recovery_score": 72}, "readiness": {}, "survey": {}})
    assert easier["verdict"] == "yes", easier
    # Weaker day: the suggestion skips straight to the level that is a yes.
    weak = advice(asleep_minutes_last_night=360, recovery_score=72, pred=5.4)
    assert weak["verdict"] == "caution" and weak["adjustment"]["intensity"] == "light", weak
    walk = advice("light", asleep_minutes_last_night=300, recovery_score=40)
    assert walk["verdict"] == "yes", walk
    unknown = advice()
    assert unknown["rested"]["status"] == "unknown" and unknown["recovered"]["status"] == "unknown"
    assert unknown["verdict"] == "yes"  # missing data is never treated as tiredness


def test_survey_and_timing():
    r = advisor.advise({"activity": {"title": "Gym", "intensity": "vigorous", "duration_minutes": 60, "exercise": True, "minutes_before_winddown": 30},
                        "band": {"asleep_minutes_last_night": 480, "sleep_target_minutes": 480, "recovery_score": 85},
                        "survey": {"today": {"exercise_readiness": 9, "soreness": 2, "sleepiness": 2, "stress": 3}}})
    assert r["verdict"] == "caution" and any("wind-down" in x["text"] for x in r["reasons"]), r
    sore = advisor.advise({"activity": {"title": "Gym", "intensity": "vigorous", "duration_minutes": 60, "exercise": True},
                           "band": {"asleep_minutes_last_night": 480, "recovery_score": 85}, "survey": {"today": {"soreness": 9, "exercise_readiness": 8}}})
    assert sore["verdict"] == "no", sore



def test_too_long():
    # 5 h of hard gym is never a yes, even on a perfect day; suggest a sensible session instead.
    fresh = {"asleep_minutes_last_night": 480, "sleep_target_minutes": 480, "recovery_score": 85}
    r = advisor.advise({"activity": {"title": "Gym", "intensity": "vigorous", "duration_minutes": 300, "exercise": True}, "band": fresh, "survey": {}})
    assert r["verdict"] == "no" and r["label"] == "Not recommended", r
    assert r["adjustment"] == {"intensity": "vigorous", "duration_minutes": 60, "text": r["adjustment"]["text"]}, r
    assert "5 h 00 min" in r["reasons"][0]["text"]
    long_ = advisor.advise({"activity": {"title": "Gym", "intensity": "vigorous", "duration_minutes": 120, "exercise": True}, "band": fresh, "survey": {}})
    assert long_["verdict"] == "caution" and long_["adjustment"]["duration_minutes"] == 60, long_
    walk = advisor.advise({"activity": {"title": "Hike", "intensity": "light", "duration_minutes": 180, "exercise": True}, "band": fresh, "survey": {}})
    assert walk["verdict"] == "yes", walk
    # The user's case: sleepy 9/10, no band data, 5 h vigorous -> not recommended, an option that is a yes.
    tired = advisor.advise({"activity": {"title": "Gym", "intensity": "vigorous", "duration_minutes": 300, "exercise": True}, "band": {}, "survey": {"today": {"sleepiness": 9, "exercise_readiness": 9}}})
    assert tired["label"] == "Not recommended" and tired["adjustment"]["duration_minutes"] <= 60, tired


def test_latest_synced_note():
    r = advisor.advise({"activity": {"title": "Run", "intensity": "moderate", "duration_minutes": 30}, "band": {"asleep_minutes_last_night": 420, "sleep_note": "latest synced night", "recovery_score": 70, "recovery_note": "yesterday's score"}, "survey": {}})
    assert "(latest synced night)" in r["rested"]["text"] and "(yesterday's score)" in r["recovered"]["text"], r


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
