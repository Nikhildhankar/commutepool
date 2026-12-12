"""Pure-Python spatial helpers (grid blur, route-end trim, distances).

Must import nothing from FastAPI, SQLAlchemy, or GeoAlchemy2.
"""

from app.geo.distance import (
    LatLng,
    ProjectionResult,
    haversine_m,
    interpolate_point,
    polyline_length_m,
    project_point_onto_route,
)
from app.geo.privacy import blur_point, trim_route

__all__ = [
    "LatLng",
    "ProjectionResult",
    "blur_point",
    "haversine_m",
    "interpolate_point",
    "polyline_length_m",
    "project_point_onto_route",
    "trim_route",
]
