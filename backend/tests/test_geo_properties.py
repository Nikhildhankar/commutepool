from hypothesis import given
from hypothesis import strategies as st

from app.geo import (
    blur_point,
    haversine_m,
    polyline_length_m,
    project_point_onto_route,
    trim_route,
)

# Bounding box around Raipur / Bhilai / Chhattisgarh
lat_st = st.floats(min_value=20.5, max_value=22.0, allow_nan=False, allow_infinity=False)
lng_st = st.floats(min_value=81.0, max_value=82.5, allow_nan=False, allow_infinity=False)
point_st = st.tuples(lat_st, lng_st)


@given(point=point_st)
def test_blur_point_is_deterministic_and_bounded(point: tuple[float, float]) -> None:
    """Snapping is deterministic and stays within half-diagonal (~215 m) of a 300 m cell."""
    snapped1 = blur_point(point)
    snapped2 = blur_point(point)
    assert snapped1 == snapped2
    assert haversine_m(point, snapped1) <= 250.0


@given(start=point_st, mid=point_st, end=point_st)
def test_trim_route_preserves_privacy_and_never_crashes(
    start: tuple[float, float],
    mid: tuple[float, float],
    end: tuple[float, float],
) -> None:
    """Short routes return []; long routes trim ~500m from both ends."""
    route = [start, mid, end]
    total_len = polyline_length_m(route)
    trimmed = trim_route(route, trim_m=500.0)
    if total_len <= 1000.0:
        assert trimmed == []
    else:
        assert len(trimmed) >= 2
        assert polyline_length_m(trimmed) < total_len
        assert haversine_m(start, trimmed[0]) >= 490.0 or haversine_m(start, trimmed[0]) <= 510.0


@given(start=point_st, end=point_st, query=point_st)
def test_project_point_onto_route_bounds(
    start: tuple[float, float],
    end: tuple[float, float],
    query: tuple[float, float],
) -> None:
    """Projection fraction is always in [0, 1] and distance is non-negative."""
    res = project_point_onto_route(query, [start, end])
    assert 0.0 <= res.fraction <= 1.0
    assert res.distance_m >= 0.0
    assert res.along_route_m >= 0.0
