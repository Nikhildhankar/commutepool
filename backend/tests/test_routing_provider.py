import httpx
import pytest

from app.routing import (
    FakeRoutingProvider,
    OsrmRoutingProvider,
    RoutingUnavailableError,
    UnroutableError,
)


@pytest.mark.asyncio
async def test_fake_routing_provider_deterministic_and_errors() -> None:
    """FakeRoutingProvider returns deterministic routes and supports error injection."""
    p1 = (21.2514, 81.6296)
    p2 = (21.1938, 81.3509)
    provider = FakeRoutingProvider()
    res1 = await provider.route([p1, p2])
    res2 = await provider.route([p1, p2])

    assert res1 == res2
    assert res1.distance_m > 0
    assert res1.duration_s > 0
    assert res1.geometry[0] == p1
    assert res1.geometry[-1] == p2

    with pytest.raises(RoutingUnavailableError):
        await FakeRoutingProvider(fail_unavailable=True).route([p1, p2])

    with pytest.raises(UnroutableError):
        await FakeRoutingProvider(unroutable=True).route([p1, p2])


@pytest.mark.asyncio
async def test_osrm_provider_parses_geojson_and_formats_lng_lat() -> None:
    """OsrmRoutingProvider encodes lng,lat and parses GeoJSON coordinates to (lat, lng)."""
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "distance": 14200.5,
                        "duration": 1860.0,
                        "geometry": {
                            "type": "LineString",
                            "coordinates": [[81.6296, 21.2514], [81.3509, 21.1938]],
                        },
                    }
                ],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OsrmRoutingProvider("http://osrm:5000", client=client)
        res = await provider.route([(21.2514, 81.6296), (21.1938, 81.3509)])

    assert "81.6296,21.2514;81.3509,21.1938" in seen_urls[0]
    assert res.distance_m == 14200.5
    assert res.duration_s == 1860.0
    assert res.geometry == [(21.2514, 81.6296), (21.1938, 81.3509)]


@pytest.mark.asyncio
async def test_osrm_provider_raises_on_no_route_and_503() -> None:
    """NoRoute -> UnroutableError; 503 -> RoutingUnavailableError."""
    def no_route_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"code": "NoRoute", "message": "Impossible"})

    def unavailable_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(503, text="Service Unavailable")

    async with httpx.AsyncClient(transport=httpx.MockTransport(no_route_handler)) as client:
        with pytest.raises(UnroutableError):
            await OsrmRoutingProvider("http://osrm:5000", client=client).route(
                [(21.25, 81.62), (21.19, 81.35)]
            )

    async with httpx.AsyncClient(transport=httpx.MockTransport(unavailable_handler)) as client:
        with pytest.raises(RoutingUnavailableError):
            await OsrmRoutingProvider("http://osrm:5000", client=client).route(
                [(21.25, 81.62), (21.19, 81.35)]
            )
