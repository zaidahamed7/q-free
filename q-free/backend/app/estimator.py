"""Wait-time prediction that learns from each place's own history.

Every finished visit teaches the model how long one patient really takes:
- a recency-weighted average service time (recent visits count more, so it adapts
  when a new doctor is slower or a morning rush speeds things up),
- the spread of recent visits (quartiles) for an honest range instead of one number,
- the no-show rate, because people who leave shorten everyone else's wait.

Before any data exists it starts from a sensible prior and says it is still learning.
Pure functions only, so it is easy to test.
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass

MIN_DURATION, MAX_DURATION = 0.34, 90.0  # minutes; visits under ~20 s are mis-clicks and are ignored


@dataclass
class WaitModel:
    mean_min: float        # expected minutes per patient
    low_min: float         # 25th percentile of recent visits
    high_min: float        # 75th percentile of recent visits
    no_show_rate: float
    samples: int
    confidence: str        # learning | good | strong

    def to_dict(self) -> dict:
        d = asdict(self)
        for k in ("mean_min", "low_min", "high_min"):
            d[k] = round(d[k], 2)
        d["no_show_rate"] = round(self.no_show_rate, 3)
        return d


def _quantile(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * q
    lo, hi = math.floor(pos), math.ceil(pos)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)


def learn(durations: list[float], no_shows: int, finished: int,
          prior_min: float = 5.0, prior_weight: float = 3.0, alpha: float = 0.25) -> WaitModel:
    """durations: minutes per finished visit, oldest first."""
    clean = [min(d, MAX_DURATION) for d in durations if d is not None and d >= MIN_DURATION]
    n = len(clean)
    if n >= 5:
        # A ticket left open by mistake shouldn't wreck everyone's estimate:
        # cap each visit at 3x the typical (median) visit.
        med = _quantile(sorted(clean), 0.5)
        cap = max(3 * med, 2.0)
        clean = [min(d, cap) for d in clean]

    if n == 0:
        mean = prior_min
    else:
        ewma = clean[0]
        for d in clean[1:]:
            ewma = alpha * d + (1 - alpha) * ewma
        n_eff = min(n, 20)  # cap so the prior always fades, but never vanishes instantly
        mean = (prior_min * prior_weight + ewma * n_eff) / (prior_weight + n_eff)

    recent = sorted(clean[-30:])
    if n >= 5:
        low, high = _quantile(recent, 0.25), _quantile(recent, 0.75)
        # keep the band around the (recency-weighted) mean
        low, high = min(low, mean), max(high, mean)
    else:
        low, high = mean * 0.6, mean * 1.6

    total = no_shows + finished
    no_show_rate = no_shows / (total + 5) if total else 0.0  # smoothed toward 0 with little data
    no_show_rate = min(no_show_rate, 0.5)

    confidence = "learning" if n < 5 else "good" if n < 25 else "strong"
    return WaitModel(mean, low, high, no_show_rate, n, confidence)


def eta(ahead: int, counters_open: int, model: WaitModel) -> dict:
    """Minutes until this patient is called, as a range."""
    if ahead <= 0:
        return {"low": 0, "mid": 0, "high": 0}
    c = max(1, counters_open)
    expected_ahead = ahead * (1 - model.no_show_rate)
    low = expected_ahead * model.low_min / c
    mid = expected_ahead * model.mean_min / c
    high = ahead * model.high_min / c  # pessimistic edge: assume everyone shows up
    low_i, mid_i, high_i = math.floor(low), round(mid), math.ceil(high)
    high_i = max(high_i, low_i + 1, mid_i)
    return {"low": low_i, "mid": max(mid_i, low_i), "high": high_i}
