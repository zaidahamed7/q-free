from app.estimator import eta, learn


def test_prior_when_no_data():
    m = learn([], 0, 0, prior_min=5)
    assert m.confidence == "learning" and m.mean_min == 5 and m.samples == 0


def test_learns_from_history():
    m = learn([3.0] * 30, 0, 30, prior_min=10)
    assert 3.0 <= m.mean_min < 4.5  # prior fades as data arrives
    assert m.confidence == "strong"


def test_adapts_to_recent_change():
    old_then_slow = [3.0] * 25 + [9.0] * 6
    m = learn(old_then_slow, 0, 31)
    assert m.mean_min > 6  # recent slow visits dominate


def test_outliers_clipped():
    m = learn([4.0] * 10 + [600.0], 0, 11)  # someone left a ticket open for 10 hours
    assert m.mean_min < 20


def test_no_shows_shorten_wait():
    base = learn([5.0] * 20, 0, 20)
    flaky = learn([5.0] * 20, 10, 20)
    assert flaky.no_show_rate > 0
    assert eta(10, 1, flaky)["mid"] < eta(10, 1, base)["mid"]


def test_eta_scales_with_counters_and_position():
    m = learn([6.0] * 20, 0, 20)
    assert eta(0, 2, m) == {"low": 0, "mid": 0, "high": 0}
    one, two = eta(6, 1, m), eta(6, 2, m)
    assert two["mid"] < one["mid"]
    assert one["low"] <= one["mid"] <= one["high"]


def test_misclicks_ignored():
    m = learn([5.0] * 10 + [0.05] * 10, 0, 20)  # staff double-clicked "Call next" ten times
    assert m.samples == 10 and m.mean_min > 4
