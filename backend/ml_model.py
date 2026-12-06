"""
Green Light readiness model: predicts a person's morning self-reported exercise readiness (0-10)
from their band data and yesterday evening's survey, and LEARNS FROM THEIR OWN CHECK-INS.

Method: Bayesian linear regression (ridge with an informative prior).
  - Before any check-ins the model uses a starter prior: sensible weights for recovery, sleep,
    HRV and resting heart rate relative to the person's own 7-day baseline.
  - Every morning check-in (label = "Ready to exercise?" 0-10) is a training example. The
    posterior weights move from the prior toward what fits that person:
        w = (X^T X + L)^-1 (X^T y + L w0)
  - With 5+ check-ins it reports leave-one-out MAE against a "your average" baseline, so the
    accuracy shown is measured, never invented.
Pure Python (no numpy) so the Render build stays small.
"""

MODEL_VERSION = "green-light-bayes-ridge-0.2"

# (name, label, prior weight, how to scale the raw value)
FEATURES = [
    ("recovery", "Recovery score", 0.9),
    ("sleep_score", "Sleep score", 0.4),
    ("hrv_vs_usual", "HRV vs your usual", 0.5),
    ("rhr_vs_usual", "Resting heart rate vs your usual", -0.5),
    ("sleep_hours", "Hours asleep", 0.6),
    ("energy_prev", "Last night's energy (evening survey)", 0.5),
    ("load_prev", "Yesterday's hard exercise", -0.4),
]
PRIOR_INTERCEPT = 6.0
PRIOR_PRECISION = 3.0  # each weight is worth ~3 check-ins of evidence
INTERCEPT_PRECISION = 1.0  # the personal average adapts quickly
PERSONAL_AFTER = 5


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def feature_map(features):
    """Pulse Plan's feature list -> {name: value or None}."""
    out = {}
    for f in features or []:
        if isinstance(f, dict):
            name, value, missing = f.get("name"), f.get("value"), f.get("missing")
        else:
            name, value, missing = f.name, f.value, f.missing
        out[name] = None if missing else _num(value)
    return out


def transform(raw):
    """Scale raw values so 0 means 'typical for you'. Missing stays neutral (0), never 'low'."""
    def rel(cur, base, scale):
        if cur is None or base is None or base == 0:
            return None
        return ((cur - base) / base) / scale

    rec = raw.get("sensorbio_recovery_score")
    ss = raw.get("sensorbio_sleep_score")
    asleep = raw.get("asleep_minutes")
    energy = raw.get("evening_energy_prev")
    load = raw.get("vigorous_minutes_prev")
    vals = {
        "recovery": None if rec is None else (rec - 60) / 20,
        "sleep_score": None if ss is None else (ss - 70) / 15,
        "hrv_vs_usual": rel(raw.get("hrv_rmssd"), raw.get("hrv_rmssd_prior7_mean"), 0.15),
        "rhr_vs_usual": rel(raw.get("resting_hr"), raw.get("resting_hr_prior7_mean"), 0.05),
        "sleep_hours": None if asleep is None else (asleep - 450) / 60,
        "energy_prev": None if energy is None else (energy - 5) / 2.5,
        "load_prev": None if load is None else min(load, 180) / 60,
    }
    present = [k for k, v in vals.items() if v is not None]
    x = [1.0] + [max(-3.0, min(3.0, vals[name])) if vals[name] is not None else 0.0 for name, _, _ in FEATURES]
    return x, present, vals


def _solve(a, b):
    """Gaussian elimination with partial pivoting for a small dense system."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        m[col], m[piv] = m[piv], m[col]
        p = m[col][col]
        if abs(p) < 1e-12:
            raise ValueError("singular system")
        for r in range(n):
            if r != col:
                f = m[r][col] / p
                if f:
                    for c in range(col, n + 1):
                        m[r][c] -= f * m[col][c]
    return [m[i][n] / m[i][i] for i in range(n)]


def prior():
    w0 = [PRIOR_INTERCEPT] + [w for _, _, w in FEATURES]
    lam = [INTERCEPT_PRECISION] + [PRIOR_PRECISION] * len(FEATURES)
    return w0, lam


def fit(xs, ys):
    w0, lam = prior()
    k = len(w0)
    a = [[lam[i] if i == j else 0.0 for j in range(k)] for i in range(k)]
    b = [lam[i] * w0[i] for i in range(k)]
    for x, y in zip(xs, ys):
        for i in range(k):
            b[i] += x[i] * y
            for j in range(k):
                a[i][j] += x[i] * x[j]
    return _solve(a, b)


def predict_one(w, x):
    return max(0.0, min(10.0, sum(wi * xi for wi, xi in zip(w, x))))


def evaluate(xs, ys):
    """Leave-one-out MAE of the model vs. predicting the person's own average."""
    n = len(ys)
    if n < PERSONAL_AFTER:
        return None
    model_err, base_err = 0.0, 0.0
    for i in range(n):
        tx, ty = xs[:i] + xs[i + 1:], ys[:i] + ys[i + 1:]
        model_err += abs(predict_one(fit(tx, ty), xs[i]) - ys[i])
        base_err += abs(sum(ty) / len(ty) - ys[i])
    return {
        "metric": "MAE",
        "value": round(model_err / n, 2),
        "baseline_mae": round(base_err / n, 2),
        "baseline": "your average check-in",
        "n_labels": n,
        "validation": "leave-one-out on this person's check-ins",
    }


def predict(today_features, history):
    """
    today_features: Pulse Plan feature list for the assessment date.
    history: [{"date", "features", "label", "label_source"}] (the person's own check-ins).
    """
    x, present, vals = transform(feature_map(today_features))
    if not present:
        return {"status": "insufficient_data", "message": "No band or survey data for today yet."}

    xs, ys, sources = [], [], set()
    for h in history or []:
        label = _num(h.get("label"))
        if label is None or not 0 <= label <= 10:
            continue
        hx, hp, _ = transform(feature_map(h.get("features")))
        if not hp:
            continue
        xs.append(hx)
        ys.append(label)
        sources.add(h.get("label_source") or "participant")

    w = fit(xs, ys)
    pred = round(predict_one(w, x), 1)
    n = len(ys)
    stage = "starter" if n == 0 else "learning" if n < PERSONAL_AFTER else "personal"

    drivers = []
    for i, (name, label, _) in enumerate(FEATURES, start=1):
        if vals[name] is None:
            continue
        effect = w[i] * x[i]
        if abs(effect) >= 0.15:
            drivers.append({"feature": name, "label": label, "effect": round(effect, 1)})
    drivers.sort(key=lambda d: -abs(d["effect"]))

    synthetic = sources == {"synthetic"}
    msg = {
        "starter": "Starter estimate from your band data. It personalises as you do morning check-ins.",
        "learning": f"Learning from {n} of your check-ins; fully personal after {PERSONAL_AFTER}.",
        "personal": f"Personalised from {n} of your check-ins.",
    }[stage]
    if synthetic:
        msg = msg.replace("your check-ins", "synthetic demo check-ins")
    return {
        "status": "available",
        "predicted_readiness": pred,
        "model_version": MODEL_VERSION,
        "stage": stage,
        "labels_used": n,
        "label_source": "synthetic" if synthetic else "participant" if n else None,
        "drivers": drivers[:3],
        "evaluation": evaluate(xs, ys),
        "message": msg,
    }
