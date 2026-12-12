import asyncio
from collections.abc import Sequence

import httpx

from app.geo.distance import LatLng
from app.routing.provider import RouteResult, RoutingUnavailableError, UnroutableError


class OsrmRoutingProvider:
    """Async OSRM HTTP routing provider with bounded concurrency."""

    def __init__(
        self,
        base_url: str,
        timeout_s: float = 2.5,
        max_concurrency: int = 5,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout_s = timeout_s
        self._semaphore = asyncio.Semaphore(max_concurrency)
        self._external_client = client

    async def route(self, waypoints: Sequence[LatLng]) -> RouteResult:
        """Query OSRM /route/v1/driving for ordered (lat, lng) waypoints."""
        if len(waypoints) < 2:
            raise ValueError("At least two waypoints are required")

        # OSRM expects longitude,latitude pairs separated by ';'
        coord_str = ";".join(f"{lng},{lat}" for lat, lng in waypoints)
        url = (
            f"{self._base_url}/route/v1/driving/{coord_str}"
            "?overview=full&geometries=geojson"
        )

        async with self._semaphore:
            try:
                if self._external_client is not None:
                    resp = await self._external_client.get(url, timeout=self._timeout_s)
                else:
                    async with httpx.AsyncClient(timeout=self._timeout_s) as client:
                        resp = await client.get(url)
            except httpx.HTTPError as exc:
                raise RoutingUnavailableError("Routing engine request failed") from exc

        if resp.status_code >= 500:
            raise RoutingUnavailableError(f"Routing engine returned {resp.status_code}")

        try:
            data = resp.json()
        except ValueError as exc:
            raise RoutingUnavailableError("Invalid JSON from routing engine") from exc

        code = data.get("code")
        if code in {"NoRoute", "NoSegment"} or resp.status_code == 400:
            raise UnroutableError(data.get("message", "No driving route found"))
        if code != "Ok" or not data.get("routes"):
            raise RoutingUnavailableError(f"Unexpected OSRM response code: {code}")

        best = data["routes"][0]
        raw_coords = best.get("geometry", {}).get("coordinates", [])
        geometry: list[LatLng] = [(float(coord[1]), float(coord[0])) for coord in raw_coords]
        return RouteResult(
            distance_m=float(best["distance"]),
            duration_s=float(best["duration"]),
            geometry=geometry,
        )
