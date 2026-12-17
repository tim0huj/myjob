import json
from pathlib import Path

from myjob_pipeline import esco, load, onet

FIXTURES = Path(__file__).parent / "fixtures"


def test_esco_occupations_keep_isco_code_and_dedupe_labels():
    analyst, manager = esco.parse_occupations(FIXTURES / "esco")
    assert analyst.name == "data analyst"
    assert analyst.isco_code == "2511"
    assert [l.text for l in analyst.labels] == ["data analyst", "data analysts", "analytics specialist"]
    assert analyst.labels[0].preferred and not analyst.labels[1].preferred
    assert manager.isco_code is None


def test_esco_skill_kinds_and_relation_weights():
    skill, knowledge = esco.parse_skills(FIXTURES / "esco")
    assert (skill.kind, knowledge.kind) == ("skill", "knowledge")
    essential, optional = esco.parse_relations(FIXTURES / "esco")
    assert (essential.relation, essential.weight) == ("essential", 1.0)
    assert (optional.relation, optional.weight) == ("optional", 0.5)


def test_onet_occupation_keeps_quotes_in_description():
    (occupation,) = onet.parse_occupations(FIXTURES / "onet")
    assert occupation.code == "15-2051.00"
    assert '"analytics"' in occupation.description


def test_onet_importance_becomes_weight_and_level_rows_are_ignored():
    skills, relations = onet.parse_skills_and_relations(FIXTURES / "onet")
    by_code = {s.code: s for s in skills}
    assert by_code["2.A.1.a"].kind == "skill"
    assert by_code["2.C.4.a"].kind == "knowledge"
    assert by_code["tech:python"].kind == "tool"
    weights = {r.skill_code: (r.relation, r.weight) for r in relations}
    assert weights == {
        "2.A.1.a": ("essential", 0.75),
        "2.B.3.k": ("optional", 0.25),
        "2.C.4.a": ("essential", 1.0),
        "tech:python": ("optional", 0.8),
        "tech:minitab": ("optional", 0.5),
    }


def test_load_rows_have_unique_keys_and_json_payload():
    records = load.collect("esco", FIXTURES / "esco", "en") + load.collect("onet", FIXTURES / "onet", "en")
    rows = [load.to_row(r, "test") for r in records]
    assert len({row[:4] for row in rows}) == len(rows) == 17
    assert json.loads(rows[0][4])["name"] == "data analyst"


def test_onet_31_layout_reads_split_skill_files_and_job_titles():
    (occupation,) = onet.parse_occupations(FIXTURES / "onet31")
    assert [l.text for l in occupation.labels] == ["Data Scientists", "Data Science Analyst"]
    skills, relations = onet.parse_skills_and_relations(FIXTURES / "onet31")
    assert {s.code: s.kind for s in skills} == {
        "2.A.1.a": "skill",
        "2.B.1.a": "skill",
        "2.C.4.a": "knowledge",
        "tech:python": "tool",
    }
    python = next(s for s in skills if s.code == "tech:python")
    assert python.description == "Object or component oriented development software"
    assert len(relations) == 4


def test_esco_repeated_concept_rows_are_read_once(tmp_path):
    header = "conceptType,conceptUri,iscoGroup,preferredLabel,altLabels,description\n"
    row = "Occupation,http://data.europa.eu/esco/occupation/a1,2511,data analyst,,x\n"
    (tmp_path / "occupations_en.csv").write_text(header + row + row)
    assert len(list(esco.parse_occupations(tmp_path))) == 1
