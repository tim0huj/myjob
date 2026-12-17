"""Turns matched evidence into occupation and skill shares (plan: "비율 계산식").

All weights here are starting values to be tuned against test-user results.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

DOCUMENT_WEIGHT = {
    "kpi": 1.0,
    "work_log": 1.0,
    "output": 1.0,
    "work_description": 0.8,
    "interview": 0.8,
    "resume": 0.8,
    "job_description": 0.6,  # requirements, not work actually done
}
RECENT_YEARS = 2.0
YEARLY_DECAY = 0.15
MIN_OCCUPATION_SHARE = 0.05
OTHER = "other"


@dataclass(frozen=True)
class Evidence:
    skill_id: str
    document_kind: str
    confidence: float  # 0..1 from the matching step
    years_ago: float = 0.0  # how long ago the work ended


def recency(years_ago: float) -> float:
    """1.0 for the last two years, then 15% less for each further year."""
    return (1 - YEARLY_DECAY) ** max(0.0, years_ago - RECENT_YEARS)


def evidence_weight(evidence: Evidence) -> float:
    return (
        DOCUMENT_WEIGHT[evidence.document_kind]
        * recency(evidence.years_ago)
        * evidence.confidence
    )


def _normalise(scores: Mapping[str, float]) -> dict[str, float]:
    total = sum(scores.values())
    if total <= 0:
        return {}
    ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))
    return {key: value / total for key, value in ranked if value > 0}


def skill_shares(evidence: Iterable[Evidence]) -> dict[str, float]:
    """Share of each skill, largest first, summing to 1."""
    scores: dict[str, float] = defaultdict(float)
    for item in evidence:
        scores[item.skill_id] += evidence_weight(item)
    return _normalise(scores)


def occupation_shares(
    skills: Mapping[str, float],
    occupation_skills: Mapping[str, Mapping[str, float]],
    time_shares: Mapping[str, float] | None = None,
) -> dict[str, float]:
    """Share of each occupation, largest first, summing to 1.

    occupation_skills maps occupation id -> {skill id: weight 0..1}.
    time_shares, from the follow-up survey, multiplies an occupation's score by
    the share of working time the user reported for it.
    Occupations under 5% are folded into "other".
    """
    scores: dict[str, float] = {}
    for occupation_id, weights in occupation_skills.items():
        score = sum(share * weights.get(skill_id, 0.0) for skill_id, share in skills.items())
        if time_shares and occupation_id in time_shares:
            score *= time_shares[occupation_id]
        scores[occupation_id] = score

    shares = _normalise(scores)
    kept = {key: value for key, value in shares.items() if value >= MIN_OCCUPATION_SHARE}
    other = sum(value for key, value in shares.items() if key not in kept)
    if other > 0:
        kept[OTHER] = other
    return kept


def top(shares: Mapping[str, float], n: int) -> list[tuple[str, float]]:
    """The n largest named entries, for the report's Top 3 jobs and Top 7 skills."""
    return [(key, value) for key, value in shares.items() if key != OTHER][:n]
