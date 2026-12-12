import math
from dataclasses import dataclass

LatLng = tuple[float, float]

EARTH_RADIUS_M = 6_371_000.0


@dataclass(frozen=True, slots=True)
class ProjectionResult:
    """Result of projecting a point onto a polyline route."""

    snapped_point: LatLng
    distance_m: float
    along_route_m: float
    fraction: float


def haversine_m(a: LatLng, b: LatLng) -> float:
    """Return great-circle distance in metres between two (lat, lng) points."""
    lat1, lng1 = math.radians(a[0]), math.radians(a[1])
    lat2, lng2 = math.radians(b[0]), math.radians(b[1])
    dlat = lat2 - lat1
    dlng = lng2 - lng1
    sin_half = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(sin_half)))


def polyline_length_m(points: list[LatLng]) -> float:
    """Return total Haversine length in metres along a polyline."""
    if len(points) < 2:
        return 0.0
    return sum(haversine_m(points[i], points[i + 1]) for i in range(len(points) - 1))


def interpolate_point(a: LatLng, b: LatLng, t: float) -> LatLng:
    """Linearly interpolate between (lat, lng) points a and b for t in [0, 1]."""
    clamped = max(0.0, min(1.0, t))
    return (
        a[0] + (b[0] - a[0]) * clamped,
        a[1] + (b[1] - a[1]) * clamped,
    )


def project_point_onto_route(point: LatLng, route: list[LatLng]) -> ProjectionResult:
    """Project a (lat, lng) point onto the closest segment of a route polyline."""
    if not route:
        raise ValueError("Route must contain at least one point")
    if len(route) == 1:
        return ProjectionResult(
            snapped_point=route[0],
            distance_m=haversine_m(point, route[0]),
            along_route_m=0.0,
            fraction=0.0,
        )

    ref_lat_rad = math.radians(point[0])
    cos_lat = max(1e-9, math.cos(ref_lat_rad))

    def to_xy(p: LatLng) -> tuple[float, float]:
        return (p[1] * cos_lat, p[0])

    px, py = to_xy(point)
    total_len = polyline_length_m(route)
    cumulative_m = 0.0

    best_dist = math.inf
    best_point = route[0]
    best_along = 0.0

    for i in range(len(route) - 1):
        a = route[i]
        b = route[i + 1]
        seg_len = haversine_m(a, b)
        ax, ay = to_xy(a)
        bx, by = to_xy(b)
        dx = bx - ax
        dy = by - ay
        denom = dx * dx + dy * dy
        t = 0.0 if denom == 0.0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / denom))
        candidate = interpolate_point(a, b, t)
        dist = haversine_m(point, candidate)
        if dist < best_dist:
            best_dist = dist
            best_point = candidate
            best_along = cumulative_m + seg_len * t
        cumulative_m += seg_len

    fraction = 0.0 if total_len == 0.0 else max(0.0, min(1.0, best_along / total_len))
    return ProjectionResult(
        snapped_point=best_point,
        distance_m=best_dist,
        along_route_m=best_along,
        fraction=fraction,
    )
