import math

from app.geo.distance import LatLng, haversine_m, interpolate_point, polyline_length_m

METRES_PER_DEG_LAT = 111_320.0


def blur_point(
    point: LatLng,
    grid_m: float = 300.0,
    ref_lat: float = 21.25,
) -> LatLng:
    """Deterministically snap (lat, lng) to the center of a ~grid_m x grid_m cell."""
    if grid_m <= 0:
        raise ValueError("grid_m must be positive")
    lat_step = grid_m / METRES_PER_DEG_LAT
    cos_lat = max(1e-6, math.cos(math.radians(ref_lat)))
    lng_step = grid_m / (METRES_PER_DEG_LAT * cos_lat)

    lat_cell = math.floor(point[0] / lat_step)
    lng_cell = math.floor(point[1] / lng_step)
    return (
        (lat_cell + 0.5) * lat_step,
        (lng_cell + 0.5) * lng_step,
    )


def _point_at_distance(route: list[LatLng], target_m: float) -> tuple[int, LatLng]:
    """Return (segment_index, point) at target_m along the route."""
    if target_m <= 0.0:
        return 0, route[0]
    acc = 0.0
    for i in range(len(route) - 1):
        seg_len = haversine_m(route[i], route[i + 1])
        if seg_len > 0.0 and acc + seg_len >= target_m:
            t = (target_m - acc) / seg_len
            return i, interpolate_point(route[i], route[i + 1], t)
        acc += seg_len
    return len(route) - 2, route[-1]


def trim_route(route: list[LatLng], trim_m: float = 500.0) -> list[LatLng]:
    """Trim trim_m from both ends of a route polyline.

    Returns [] if the route is shorter than or equal to 2 * trim_m so home endpoints
    cannot be inferred on very short routes.
    """
    if len(route) < 2:
        return []
    if trim_m <= 0.0:
        return list(route)

    total_len = polyline_length_m(route)
    if total_len <= 2.0 * trim_m:
        return []

    start_idx, start_pt = _point_at_distance(route, trim_m)
    end_idx, end_pt = _point_at_distance(route, total_len - trim_m)

    if start_idx == end_idx:
        return [start_pt, end_pt]

    trimmed: list[LatLng] = [start_pt]
    for i in range(start_idx + 1, end_idx + 1):
        if route[i] != trimmed[-1]:
            trimmed.append(route[i])
    if end_pt != trimmed[-1]:
        trimmed.append(end_pt)
    return trimmed
