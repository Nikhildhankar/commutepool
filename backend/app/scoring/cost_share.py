from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal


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
