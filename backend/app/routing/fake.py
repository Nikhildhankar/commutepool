from collections.abc import Sequence

from app.geo.distance import LatLng, haversine_m, interpolate_point
from app.routing.provider import RouteResult, RoutingUnavailableError, UnroutableError


class FakeRoutingProvider:
    """Deterministic offline RoutingProvider for unit, property, and API tests."""

    def __init__(
        self,
        speed_mps: float = 8.33,
        road_factor: float = 1.25,
        fail_unavailable: bool = False,
        unroutable: bool = False,
    ) -> None:
        self.speed_mps = speed_mps
        self.road_factor = road_factor
        self.fail_unavailable = fail_unavailable
        self.unroutable = unroutable
        self.calls: list[list[LatLng]] = []

    async def route(self, waypoints: Sequence[LatLng]) -> RouteResult:
        """Compute deterministic synthetic route along waypoints."""
        if len(waypoints) < 2:
            raise ValueError("At least two waypoints are required")
        self.calls.append(list(waypoints))

        if self.fail_unavailable:
            raise RoutingUnavailableError("Simulated routing outage")
        if self.unroutable:
            raise UnroutableError("Simulated unroutable points")

        total_distance_m = 0.0
        geometry: list[LatLng] = [waypoints[0]]
        for i in range(len(waypoints) - 1):
            a = waypoints[i]
            b = waypoints[i + 1]
            seg_m = haversine_m(a, b) * self.road_factor
            total_distance_m += seg_m
            # Add intermediate vertices so 500m trimming & projection work smoothly
            for step in range(1, 5):
                geometry.append(interpolate_point(a, b, step / 4.0))

        duration_s = total_distance_m / max(0.1, self.speed_mps)
        return RouteResult(
            distance_m=total_distance_m,
            duration_s=duration_s,
            geometry=geometry,
        )
