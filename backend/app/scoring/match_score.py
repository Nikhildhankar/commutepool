from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

MeetingMode = Literal["door", "route"]


@dataclass(frozen=True, slots=True)
class ScoringWeights:
    """Weights for detour, walk distance, and time fit penalties."""

    detour: float = 0.5
    walk: float = 0.2
    time: float = 0.3


@dataclass(frozen=True, slots=True)
class MeetingOptionInput:
    """Candidate metrics for one meeting option (door or route)."""

    mode: MeetingMode
    detour_s: float
    walk_m: float
    time_diff_s: float


@dataclass(frozen=True, slots=True)
class ScoredOption:
    """Validated and scored meeting option."""

    mode: MeetingMode
    detour_s: float
    walk_m: float
    time_diff_s: float
    penalty: float
    score: int
    reason: str


def compute_penalty(
    detour_s: float,
    max_detour_s: float,
    walk_m: float,
    max_walk_m: float,
    time_diff_s: float,
    time_window_s: float,
    weights: ScoringWeights = ScoringWeights(),
) -> float:
    """Compute weighted penalty before clamping."""
    detour_ratio = (
        0.0 if max_detour_s <= 0 and detour_s <= 0
        else (1.0 if max_detour_s <= 0 else max(0.0, detour_s) / max_detour_s)
    )
    walk_ratio = 0.0 if max_walk_m <= 0 else max(0.0, walk_m) / max_walk_m
    time_ratio = 0.0 if time_window_s <= 0 else abs(time_diff_s) / time_window_s

    return (
        weights.detour * detour_ratio
        + weights.walk * walk_ratio
        + weights.time * time_ratio
    )


def penalty_to_score(penalty: float) -> int:
    """Convert penalty to integer 0..100 using round-half-up."""
    clamped = max(0.0, min(1.0, penalty))
    raw = Decimal(str(100.0 * (1.0 - clamped)))
    return int(raw.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def compute_score(
    detour_s: float,
    max_detour_s: float,
    walk_m: float,
    max_walk_m: float,
    time_diff_s: float,
    time_window_s: float,
    weights: ScoringWeights = ScoringWeights(),
) -> int:
    """Compute integer match score (0 to 100) per PRD Section 4.4."""
    penalty = compute_penalty(
        detour_s=detour_s,
        max_detour_s=max_detour_s,
        walk_m=walk_m,
        max_walk_m=max_walk_m,
        time_diff_s=time_diff_s,
        time_window_s=time_window_s,
        weights=weights,
    )
    return penalty_to_score(penalty)


def format_match_reason(mode: MeetingMode, walk_m: float, detour_s: float) -> str:
    """Build concise one-line explanation for match cards."""
    if mode == "route":
        return f"Meet on route, you walk {round(max(0.0, walk_m))} m"
    detour_min = round(max(0.0, detour_s) / 60.0)
    return f"Door pickup, driver adds {detour_min} min"


def pick_best_meeting_option(
    options: list[MeetingOptionInput],
    max_detour_s: float,
    max_walk_m: float,
    time_window_s: float,
    weights: ScoringWeights = ScoringWeights(),
) -> ScoredOption | None:
    """Filter valid meeting options against limits and return the lowest-penalty option."""
    valid: list[ScoredOption] = []
    for opt in options:
        if opt.detour_s > max_detour_s:
            continue
        if opt.walk_m > max_walk_m:
            continue
        if abs(opt.time_diff_s) > time_window_s:
            continue
        penalty = compute_penalty(
            detour_s=opt.detour_s,
            max_detour_s=max_detour_s,
            walk_m=opt.walk_m,
            max_walk_m=max_walk_m,
            time_diff_s=opt.time_diff_s,
            time_window_s=time_window_s,
            weights=weights,
        )
        valid.append(
            ScoredOption(
                mode=opt.mode,
                detour_s=opt.detour_s,
                walk_m=opt.walk_m,
                time_diff_s=opt.time_diff_s,
                penalty=penalty,
                score=penalty_to_score(penalty),
                reason=format_match_reason(opt.mode, opt.walk_m, opt.detour_s),
            )
        )
    if not valid:
        return None
    # Deterministic tie-break: lowest penalty, then prefer 'route' over 'door'
    return min(valid, key=lambda o: (o.penalty, 0 if o.mode == "route" else 1))
