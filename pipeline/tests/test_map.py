from pathlib import Path

import pytest

from myjob_pipeline import connect, dedupe, snapshot, unify
from myjob_pipeline.esco import SkillGroup
from myjob_pipeline.models import Label, OccupationRecord, RelationRecord, SkillRecord
from myjob_pipeline.vectors import HASH, Vectors, top_k


def esco_skill(code, name, *alts, kind="knowledge"):
    labels = (Label("en", name, True), *(Label("en", a) for a in alts))
    return SkillRecord("esco", code, name, kind, labels=labels)


ESCO_SKILLS = [
    esco_skill("e:python", "Python (computer programming)"),
    esco_skill("e:hadoop", "Hadoop", "Apache Hadoop"),
    esco_skill("e:sheets", "use spreadsheets software", "Google Sheets", kind="skill"),
    esco_skill("e:creative", "think creatively", "design", kind="skill"),
]


def onet_skill(code, name, kind, category=""):
    return SkillRecord("onet", code, name, kind, category, labels=(Label("en", name, True),))


ONET_SKILLS = [
    onet_skill("tech:python", "Python", "tool", "Development software"),
    onet_skill("tech:apache hadoop", "Apache Hadoop", "tool", "Data base software"),
    onet_skill("tech:google sheets", "Google Sheets", "tool", "Spreadsheet software"),
    onet_skill("2.C.1", "Design", "knowledge"),
]


def test_duplicates_examples_and_unrelated_label_matches_are_told_apart():
    found = dedupe.find_duplicates(ESCO_SKILLS, ONET_SKILLS, Vectors(HASH))
    assert found.merges["tech:python"].method == "name"
    assert (found.merges["tech:apache hadoop"].esco_code, found.merges["tech:apache hadoop"].method) == ("e:hadoop", "label")
    # ESCO lists Google Sheets as an example of a broader skill: kept, with that skill as parent.
    assert "tech:google sheets" not in found.merges and found.parents == {"tech:google sheets": "e:sheets"}
    # "design" is only a loose label of "think creatively": neither merged nor a child.
    assert "2.C.1" not in found.merges and "2.C.1" not in found.parents


def build():
    vectors = Vectors(HASH)
    found = dedupe.find_duplicates(ESCO_SKILLS, ONET_SKILLS, vectors)
    unifier = unify.Unifier()
    occupations = [OccupationRecord("esco", f"o:{n}", f"job {n}") for n in "abc"]
    relations = [
        RelationRecord("esco", "o:a", "e:python", "essential", 1.0),
        RelationRecord("esco", "o:b", "e:python", "essential", 1.0),
        RelationRecord("esco", "o:a", "e:hadoop", "essential", 1.0),
        RelationRecord("esco", "o:b", "e:hadoop", "optional", 0.5),
        RelationRecord("esco", "o:c", "e:creative", "essential", 1.0),
    ]
    unifier.add_esco([], occupations, ESCO_SKILLS, relations)
    unifier.add_onet(
        [], ONET_SKILLS, [], [], {code: (m.esco_code, m.method, m.score) for code, m in found.merges.items()}
    )
    groups = [
        SkillGroup("g:S", "S", "skills"),
        SkillGroup("g:S5", "S5", "working with computers"),
        SkillGroup("g:K", "K", "knowledge"),
    ]
    broader = [("g:S5", "g:S"), ("e:python", "g:K"), ("e:hadoop", "g:K"), ("e:sheets", "g:S5"), ("e:creative", "g:S")]
    connected = connect.connect(
        unifier.out,
        unifier.skill_ids,
        vectors,
        groups=groups,
        broader=broader,
        esco_relations=[("e:python", "e:sheets", "optional")],
        onet_skills=ONET_SKILLS,
        example_of=found.parents,
    )
    return unifier, connected


def test_merged_skills_are_recorded_and_not_duplicated():
    unifier, _ = build()
    names = [s[1] for s in unifier.out.skills]
    assert names.count("Apache Hadoop") == 0 and "Google Sheets" in names and "Design" in names
    assert {(m[2], m[4]) for m in unifier.out.merges} == {("Python", "name"), ("Apache Hadoop", "label")}
    hadoop = unifier.skill_ids["e:hadoop"]
    assert ("skill", hadoop, "en", "Apache Hadoop", "onet-match", "tech:apache hadoop") in unifier.out.aliases


def test_every_skill_gets_a_group_and_tools_sit_under_their_category():
    unifier, connected = build()
    ids = unifier.skill_ids
    assert set(connected.skill_group) == {s[0] for s in unifier.out.skills}
    assert connected.skill_group[ids["e:python"]] == "sgrp_K"
    sheets = ids["tech:google sheets"]
    assert connected.skill_group[sheets] == "sgrp_onet_spreadsheet_software"
    assert ("sgrp_onet_spreadsheet_software", "Spreadsheet software", "", "", "sgrp_S5", "onet") in connected.groups
    assert ("sgrp_S5", "working with computers", "", "S5", "sgrp_S", "esco") in connected.groups
    assert ("broader", sheets, ids["e:sheets"], 1.0, "esco-label") in connected.edges


def test_related_edges_are_stored_once_with_their_sources():
    unifier, connected = build()
    python, hadoop, sheets = (unifier.skill_ids[c] for c in ("e:python", "e:hadoop", "e:sheets"))
    related = {(e[1], e[2]): e for e in connected.edges if e[0] == "skill_related"}
    assert related[tuple(sorted((python, sheets)))][3:] == (0.7, "esco")
    assert "together" in related[tuple(sorted((python, hadoop)))][4]
    assert all(a < b for a, b in related)
    occupations = {(e[1], e[2]) for e in connected.edges if e[0] == "occupation_related"}
    assert occupations == {("occ_000001", "occ_000002")}


def test_snapshot_round_trip_and_hash(tmp_path: Path):
    unifier, connected = build()
    out = unifier.out
    tables = {
        "occupations": out.occupations,
        "skill_groups": connected.groups,
        "skills": [(*row, connected.skill_group.get(row[0])) for row in out.skills],
        "aliases": out.aliases,
        "occupation_skills": out.links,
        "skill_merges": out.merges,
        "edges": connected.edges,
    }
    manifest = snapshot.write(snapshot.Snapshot(tables, {"sources": {"esco": "test"}}), tmp_path)
    again = snapshot.read(tmp_path)
    assert again.manifest["content_hash"] == manifest["content_hash"] == snapshot.content_hash(again.tables)
    assert manifest["counts"]["skills"] == len(out.skills)
    # The order of rows does not matter; any change in content does.
    shuffled = {name: list(reversed(rows)) for name, rows in tables.items()}
    assert snapshot.content_hash(shuffled) == manifest["content_hash"]
    shuffled["edges"] = shuffled["edges"][1:]
    assert snapshot.content_hash(shuffled) != manifest["content_hash"]

    (tmp_path / "manifest.json").write_text(
        (tmp_path / "manifest.json").read_text().replace(manifest["content_hash"], "0" * 64)
    )
    with pytest.raises(ValueError):
        snapshot.read(tmp_path)


def test_vectors_are_cached_and_top_k_is_ordered():
    vectors = Vectors(HASH)
    first = vectors(["data analysis", "data analyst", "welding"])
    assert len(vectors.new) == 3
    assert (vectors(["welding", "data analysis"]) == first[[2, 0]]).all() and len(vectors.new) == 3
    indexes, scores = top_k(first, first, 2, skip_same_index=True)
    assert indexes[0, 0] == 1 and scores[0, 0] > scores[0, 1]


def test_meaning_alone_does_not_merge_names_made_of_different_words():
    assert dedupe._same_words("skill", "Time Management", "manage time")
    assert dedupe._same_words("tool", "Virtual reality software", "virtual reality")
    assert dedupe._same_words("tool", "Microsoft SQL Server", "SQL Server")
    assert dedupe._same_words("tool", "Data visualization software", "data visualisation software")
    assert dedupe._same_words("tool", "Agronomic modeling software", "use agronomic modelling")
    assert dedupe._same_words("tool", "Production scheduling software", "schedule production")
    assert not dedupe._same_words("tool", "SAS", "Sass")
    assert not dedupe._same_words("tool", "Opticks", "optics")
    assert not dedupe._same_words("tool", "Geometrix", "geometry")
    assert not dedupe._same_words("tool", "Mainsaver Asset Management", "asset management")
    assert not dedupe._same_words("tool", "Statistical software", "develop statistical software")
    assert not dedupe._same_words("knowledge", "Foreign Language", "translate foreign language")
