"""Pure-Python commute match scoring and penalty calculation.

Must import nothing from FastAPI, SQLAlchemy, or GeoAlchemy2.
"""

from app.scoring.cost_share import CostShare, compute_cost_share_paise
from app.scoring.match_score import (
    MeetingMode,
    MeetingOptionInput,
    ScoredOption,
    ScoringWeights,
    compute_penalty,
    compute_score,
    format_match_reason,
    penalty_to_score,
    pick_best_meeting_option,
)

__all__ = [
    "CostShare",
    "MeetingMode",
    "MeetingOptionInput",
    "ScoredOption",
    "ScoringWeights",
    "compute_cost_share_paise",
    "compute_penalty",
    "compute_score",
    "format_match_reason",
    "penalty_to_score",
    "pick_best_meeting_option",
]
