import time

import httpx
from fastapi import APIRouter, Query, Request

from app.core.rate_limit import rate_limiter

router = APIRouter(prefix="/places", tags=["places"])

_CACHE_TTL_S = 900.0
_search_cache: dict[str, tuple[float, list[dict]]] = {}
_reverse_cache: dict[tuple[float, float], tuple[float, str]] = {}

_HEADERS = {
    "User-Agent": "CommutePool/1.0 (contact@commutepool.local)",
    "Accept-Language": "en",
}


def _clean_label(display_name: str) -> str:
    parts = [p.strip() for p in display_name.split(",") if p.strip()]
    return ", ".join(parts[:2])


@router.get("/search")
async def search_places(
    request: Request,
    q: str = Query(min_length=2, max_length=120),
) -> list[dict]:
    """Cached, rate-limited Nominatim India place search."""
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"places_search:{client_ip}")

    key = q.strip().lower()
    now = time.monotonic()
    cached = _search_cache.get(key)
    if cached and now - cached[0] < _CACHE_TTL_S:
        return cached[1]

    try:
        async with httpx.AsyncClient(timeout=4.0, headers=_HEADERS) as client:
            res = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"format": "json", "countrycodes": "in", "limit": 5, "q": q.strip()},
            )
            if res.status_code != 200:
                return []
            raw = res.json()
    except httpx.HTTPError:
        return []

    mapped = [
        {
            "label": _clean_label(item.get("display_name", "")) or q.strip(),
            "lat": round(float(item["lat"]), 5),
            "lng": round(float(item["lon"]), 5),
        }
        for item in raw
        if "lat" in item and "lon" in item
    ]
    if not mapped:
        try:
            async with httpx.AsyncClient(timeout=4.0, headers=_HEADERS) as client:
                res = await client.get(
                    "https://photon.komoot.io/api/",
                    params={"q": q.strip(), "limit": 5, "lang": "en"},
                )
                if res.status_code == 200:
                    feats = res.json().get("features", [])
                    for feat in feats:
                        coords = (feat.get("geometry") or {}).get("coordinates") or []
                        props = feat.get("properties") or {}
                        if len(coords) >= 2:
                            parts = [
                                p
                                for p in (
                                    props.get("name"),
                                    props.get("city") or props.get("state"),
                                )
                                if p
                            ]
                            mapped.append(
                                {
                                    "label": ", ".join(parts) or q.strip(),
                                    "lat": round(float(coords[1]), 5),
                                    "lng": round(float(coords[0]), 5),
                                }
                            )
        except httpx.HTTPError:
            pass

    if len(_search_cache) > 1000:
        for old_key in list(_search_cache.keys())[:200]:
            _search_cache.pop(old_key, None)
    _search_cache[key] = (now, mapped)
    return mapped


@router.get("/reverse")
async def reverse_place(
    request: Request,
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
) -> dict:
    """Cached, rate-limited Nominatim reverse geocode with coordinate fallback."""
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"places_reverse:{client_ip}")

    key = (round(lat, 4), round(lng, 4))
    now = time.monotonic()
    cached = _reverse_cache.get(key)
    if cached and now - cached[0] < _CACHE_TTL_S:
        return {"label": cached[1], "lat": lat, "lng": lng}

    fallback = f"Pinned ({lat:.3f}, {lng:.3f})"
    label = fallback
    try:
        async with httpx.AsyncClient(timeout=3.5, headers=_HEADERS) as client:
            res = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"format": "json", "lat": lat, "lon": lng},
            )
            if res.status_code == 200:
                data = res.json()
                cleaned = _clean_label(data.get("display_name", ""))
                if cleaned:
                    label = cleaned
    except httpx.HTTPError:
        pass

    if len(_reverse_cache) > 1000:
        _reverse_cache.clear()
    _reverse_cache[key] = (now, label)
    return {"label": label, "lat": lat, "lng": lng}
