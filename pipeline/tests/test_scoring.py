import pytest

from myjob_pipeline.scoring import (
    OTHER,
    Evidence,
    evidence_weight,
    occupation_shares,
    recency,
    skill_shares,
    top,
)


def test_recency_is_flat_for_two_years_then_decays_15_percent_a_year():
    assert recency(0) == recency(2) == 1.0
    assert recency(3) == pytest.approx(0.85)
    assert recency(4) == pytest.approx(0.7225)


def test_job_description_counts_less_than_a_work_log():
    log = Evidence("s1", "work_log", confidence=1.0)
    jd = Evidence("s1", "job_description", confidence=1.0)
    assert evidence_weight(log) == 1.0
    assert evidence_weight(jd) == 0.6


def test_skill_shares_sum_to_one_and_are_sorted():
    shares = skill_shares(
        [
            Evidence("sql", "work_log", 1.0),
            Evidence("sql", "resume", 1.0),
            Evidence("python", "resume", 0.5, years_ago=3),
        ]
    )
    assert list(shares) == ["sql", "python"]
    assert sum(shares.values()) == pytest.approx(1.0)
    assert shares["sql"] == pytest.approx(1.8 / (1.8 + 0.8 * 0.85 * 0.5))


def test_no_evidence_gives_empty_result():
    assert skill_shares([]) == {}
    assert occupation_shares({}, {"occ_1": {"sql": 1.0}}) == {}


def test_occupation_shares_fold_small_ones_into_other():
    skills = {"sql": 0.6, "python": 0.38, "welding": 0.02}
    occupations = {
        "analyst": {"sql": 1.0, "python": 0.5},
        "engineer": {"python": 1.0, "sql": 0.5},
        "welder": {"welding": 1.0},
    }
    shares = occupation_shares(skills, occupations)
    assert list(shares) == ["analyst", "engineer", OTHER]
    assert sum(shares.values()) == pytest.approx(1.0)
    assert shares[OTHER] == pytest.approx(0.02 / (0.79 + 0.68 + 0.02))
    assert top(shares, 3) == [("analyst", shares["analyst"]), ("engineer", shares["engineer"])]


def test_survey_time_share_reorders_occupations():
    skills = {"sql": 0.5, "python": 0.5}
    occupations = {"analyst": {"sql": 1.0}, "engineer": {"python": 1.0}}
    shares = occupation_shares(skills, occupations, time_shares={"analyst": 0.2, "engineer": 0.8})
    assert shares == pytest.approx({"engineer": 0.8, "analyst": 0.2})
