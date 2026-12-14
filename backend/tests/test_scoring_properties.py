from hypothesis import given
from hypothesis import strategies as st

from app.scoring import (
    MeetingOptionInput,
    compute_cost_share_paise,
    compute_score,
    pick_best_meeting_option,
)
from app.scoring.cost_share import (
    compute_rider_share_from_rate_paise,
    suggested_and_max_rate_paise,
)


def test_prd_worked_example_karan_and_meera() -> None:
    """Verify exact PRD Section 4.4 worked example scores: Door 58, Meet on route 75."""
    door = MeetingOptionInput(mode="door", detour_s=360, walk_m=0, time_diff_s=240)
    route = MeetingOptionInput(mode="route", detour_s=60, walk_m=320, time_diff_s=240)

    best = pick_best_meeting_option(
        [door, route],
        max_detour_s=600,
        max_walk_m=800,
        time_window_s=600,
    )
    assert best is not None
    assert best.mode == "route"
    assert best.score == 75
    assert best.reason == "Meet on route, you walk 320 m"

    door_score = compute_score(360, 600, 0, 800, 240, 600)
    assert door_score == 58


@given(
    detour_s=st.floats(min_value=0.0, max_value=3600.0, allow_nan=False, allow_infinity=False),
    max_detour_s=st.floats(min_value=0.0, max_value=3600.0, allow_nan=False, allow_infinity=False),
    walk_m=st.floats(min_value=0.0, max_value=3000.0, allow_nan=False, allow_infinity=False),
    max_walk_m=st.floats(min_value=100.0, max_value=3000.0, allow_nan=False, allow_infinity=False),
    time_diff_s=st.floats(
        min_value=-3600.0, max_value=3600.0, allow_nan=False, allow_infinity=False
    ),
    time_window_s=st.floats(
        min_value=60.0, max_value=3600.0, allow_nan=False, allow_infinity=False
    ),
)
def test_score_always_between_0_and_100(
    detour_s: float,
    max_detour_s: float,
    walk_m: float,
    max_walk_m: float,
    time_diff_s: float,
    time_window_s: float,
) -> None:
    """Score is always an integer in [0, 100]."""
    score = compute_score(detour_s, max_detour_s, walk_m, max_walk_m, time_diff_s, time_window_s)
    assert isinstance(score, int)
    assert 0 <= score <= 100


@given(
    shared_m=st.floats(min_value=0.0, max_value=100_000.0, allow_nan=False, allow_infinity=False),
    cost_per_km=st.integers(min_value=0, max_value=5000),
)
def test_cost_share_always_sums_to_total(shared_m: float, cost_per_km: int) -> None:
    """Rider and driver paise shares always sum exactly to total_paise."""
    share = compute_cost_share_paise(shared_m, cost_per_km)
    assert share.rider_paise >= 0
    assert share.driver_paise >= share.rider_paise
    assert share.rider_paise + share.driver_paise == share.total_paise


def test_vehicle_type_and_cc_rates_and_caps() -> None:
    """Verify motorcycle CC tiers, car/SUV/EV rates, and share math."""
    assert suggested_and_max_rate_paise("motorcycle", 125) == (150, 250)
    assert suggested_and_max_rate_paise("motorcycle", 200) == (200, 300)
    assert suggested_and_max_rate_paise("motorcycle", 350) == (300, 400)
    assert suggested_and_max_rate_paise("car", None) == (350, 550)
    assert suggested_and_max_rate_paise("suv", None) == (450, 650)
    assert suggested_and_max_rate_paise("ev_2w", None) == (100, 180)
    assert suggested_and_max_rate_paise("ev_4w", None) == (200, 350)
    assert compute_rider_share_from_rate_paise(10_000, 150) == 1500
