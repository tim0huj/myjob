import pytest

from myjob_pipeline import analyze
from myjob_pipeline.analyze import (
    Document,
    Extraction,
    OccupationJudgement,
    OccupationPick,
    SkillCandidate,
    SkillJudgement,
    SkillPick,
    Statement,
    StatementSkills,
)


class FakeLlm:
    def __init__(self, answers):
        self.answers = answers
        self.prompts = []

    def ask(self, system, user, answer):
        self.prompts.append(user)
        return self.answers[answer]


class FakeStore:
    skills = {
        "sql": [SkillCandidate("skl_sql", "SQL", "tool", "SQL"), SkillCandidate("skl_dogs", "analyse dogs", "skill", "analyse")],
        "team": [SkillCandidate("skl_lead", "lead a team", "skill", "lead a team")],
    }

    def search_skills(self, text, n):
        return [c for key, found in self.skills.items() if key in text.lower() for c in found]

    def search_occupations(self, text, n):
        return ["occ_title"] if "analyst" in text.lower() else []

    def occupations_for_skills(self, skill_ids):
        links = {
            "occ_analyst": {"skl_sql": 1.0, "skl_lead": 0.5},
            "occ_manager": {"skl_lead": 1.0},
            "occ_dba": {"skl_sql": 1.0},
        }
        return {o: {s: w for s, w in ws.items() if s in skill_ids} for o, ws in links.items()}

    def occupation_names(self, occupation_ids):
        names = {"occ_analyst": "data analyst", "occ_manager": "department manager", "occ_dba": "database administrator", "occ_title": "business analyst"}
        return {i: names[i] for i in occupation_ids if i in names}


def answers(overrides=None):
    base = {
        Extraction: Extraction(
            job_titles=["Data Analyst"],
            statements=[
                Statement(document=1, text="Wrote SQL reports", search_terms=["SQL"], end_year=None),
                Statement(document=1, text="Led a team of three", search_terms=["team leadership"], end_year=2020),
                Statement(document=1, text="Enjoys hiking", search_terms=[], end_year=None),
            ],
        ),
        SkillJudgement: SkillJudgement(
            results=[
                StatementSkills(statement=1, skills=[SkillPick(skill_id="skl_sql", confidence=0.95), SkillPick(skill_id="skl_invented", confidence=0.9), SkillPick(skill_id="skl_dogs", confidence=0.1)]),
                StatementSkills(statement=2, skills=[SkillPick(skill_id="skl_lead", confidence=0.9)]),
                StatementSkills(statement=9, skills=[SkillPick(skill_id="skl_sql", confidence=0.9)]),
            ]
        ),
        OccupationJudgement: OccupationJudgement(
            occupations=[
                OccupationPick(occupation_id="occ_analyst", reason="Writes SQL reports."),
                OccupationPick(occupation_id="occ_manager", reason="Leads a team."),
                OccupationPick(occupation_id="occ_invented", reason="Not on the list."),
            ]
        ),
    }
    base.update(overrides or {})
    return base


def run(llm=None):
    llm = llm or FakeLlm(answers())
    return analyze.analyse([Document("resume", "text")], llm, FakeStore(), this_year=2026), llm


def test_only_candidates_from_the_map_are_kept():
    report, _ = run()
    assert [s.id for s in report.skills] == ["skl_sql", "skl_lead"]
    assert [o.id for o in report.occupations] == ["occ_analyst", "occ_manager"]
    assert report.statements == 3 and report.matched_statements == 2


def test_shares_sum_to_one_and_old_work_counts_less():
    report, _ = run()
    assert sum(s.share for s in report.skills) == pytest.approx(1.0)
    assert sum(o.share for o in report.occupations) + report.other_occupations == pytest.approx(1.0)
    sql, lead = report.skills
    # Leading ended in 2020, six years before 2026: 0.9 * 0.85^4 against 0.95 for SQL.
    assert lead.share / sql.share == pytest.approx(0.9 * 0.85**4 / 0.95)


def test_evidence_and_candidates_are_passed_on():
    report, llm = run()
    assert report.skills[0].evidence == ["Wrote SQL reports"]
    assert "skl_sql | SQL (tool)" in llm.prompts[1]
    assert "Enjoys hiking" not in llm.prompts[1]  # no candidates, so nothing to judge
    assert "occ_title | business analyst" in llm.prompts[2]  # found through the job title


def test_nothing_matched_gives_an_empty_report():
    llm = FakeLlm(answers({SkillJudgement: SkillJudgement(results=[])}))
    report, _ = run(llm)
    assert report.skills == [] and report.occupations == []
    assert "(none found)" in analyze.render(report)


def test_unknown_document_kind_is_rejected():
    with pytest.raises(ValueError):
        analyze.analyse([Document("diary", "text")], FakeLlm(answers()), FakeStore())
