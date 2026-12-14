from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

VehicleType = Literal["motorcycle", "car", "suv", "ev_2w", "ev_4w"]

# (suggested_rider_paise_per_km, max_legal_cap_paise_per_km)
_VEHICLE_RATES: dict[str, tuple[int, int]] = {
    "car": (350, 550),
    "suv": (450, 650),
    "ev_2w": (100, 180),
    "ev_4w": (200, 350),
}


def suggested_and_max_rate_paise(
    vehicle_type: str = "car",
    engine_cc: int | None = None,
) -> tuple[int, int]:
    """Return (suggested_rider_paise_per_km, max_cap_paise_per_km) by vehicle type & CC."""
    if vehicle_type == "motorcycle":
        cc = engine_cc or 125
        if cc <= 125:
            return (150, 250)
        if cc <= 250:
            return (200, 300)
        return (300, 400)
    return _VEHICLE_RATES.get(vehicle_type, (350, 550))


def compute_rider_share_from_rate_paise(
    shared_distance_m: float,
    rider_rate_paise_per_km: int,
) -> int:
    """Compute integer paise rider share from shared distance (m) and rider paise/km rate."""
    if shared_distance_m <= 0 or rider_rate_paise_per_km <= 0:
        return 0
    dec = (Decimal(str(shared_distance_m)) / Decimal("1000")) * Decimal(rider_rate_paise_per_km)
    return int(dec.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass(frozen=True, slots=True)
class CostShare:
    """Suggested fuel cost share in integer paise."""

    total_paise: int
    rider_paise: int
    driver_paise: int


def compute_cost_share_paise(shared_distance_m: float, cost_per_km_paise: int) -> CostShare:
    """Split shared route distance cost equally between rider and driver in integer paise.

    Rider pays floor(total / 2); driver covers the remainder so rider + driver == total always.
    """
    if shared_distance_m <= 0 or cost_per_km_paise <= 0:
        return CostShare(total_paise=0, rider_paise=0, driver_paise=0)

    total_dec = (Decimal(str(shared_distance_m)) / Decimal("1000")) * Decimal(cost_per_km_paise)
    total_paise = int(total_dec.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    rider_paise = total_paise // 2
    driver_paise = total_paise - rider_paise
    return CostShare(
        total_paise=total_paise,
        rider_paise=rider_paise,
        driver_paise=driver_paise,
    )
