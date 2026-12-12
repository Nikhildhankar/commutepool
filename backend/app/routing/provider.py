from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

from app.geo.distance import LatLng


class RoutingUnavailableError(Exception):
    """Raised when the routing engine cannot be reached or fails with 5xx/timeout."""


class UnroutableError(Exception):
    """Raised when no driving route exists between the supplied waypoints."""


@dataclass(frozen=True, slots=True)
class RouteResult:
    """Driving route result returned by a RoutingProvider."""

    distance_m: float
    duration_s: float
    geometry: list[LatLng]


class RoutingProvider(Protocol):
    """Async routing engine abstraction."""

    async def route(self, waypoints: Sequence[LatLng]) -> RouteResult:
        """Compute driving route through waypoints in order."""
        ...
