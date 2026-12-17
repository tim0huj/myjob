from pathlib import Path

from myjob_pipeline import esco, unify

FIXTURES = Path(__file__).parent / "fixtures" / "esco"
A1 = "http://data.europa.eu/esco/occupation/a1"
B2 = "http://data.europa.eu/esco/occupation/b2"


def build(**existing):
    return unify.unify_esco(
        unify.parse_isco_groups(FIXTURES),
        esco.parse_occupations(FIXTURES),
        esco.parse_skills(FIXTURES),
        esco.parse_relations(FIXTURES),
        **existing,
    )


def test_isco_groups_form_the_tree_with_parents_first():
    occupations = build().occupations
    assert [(o[0], o[4]) for o in occupations[:4]] == [
        ("isco_2", None),
        ("isco_25", "isco_2"),
        ("isco_251", "isco_25"),
        ("isco_2511", "isco_251"),
    ]


def test_esco_occupations_hang_under_their_isco_group():
    by_name = {o[1]: o for o in build().occupations}
    assert by_name["data analyst"][0] == "occ_000001"
    assert by_name["data analyst"][4] == "isco_2511"
    assert by_name["project manager"][4] is None  # no ISCO group in the fixture


def test_labels_become_aliases_and_links_use_unified_ids():
    unified = build()
    assert ("occupation", "occ_000001", "en", "analytics specialist", "esco", A1) in unified.aliases
    assert ("occupation", "isco_2511", "en", "Systems analysts", "isco", "2511") in unified.aliases
    assert unified.links == [
        ("occ_000001", "skl_000001", 1.0, "essential", "esco"),
        ("occ_000001", "skl_000002", 0.5, "optional", "esco"),
    ]


def test_existing_ids_are_kept_and_new_ones_continue_after_them():
    by_name = {o[1]: o[0] for o in build(existing_occupation_ids={B2: "occ_000007"}).occupations}
    assert by_name["project manager"] == "occ_000007"
    assert by_name["data analyst"] == "occ_000008"


CROSSWALK = Path(__file__).parent / "fixtures" / "crosswalk" / "onet_esco.csv"


def onet_records():
    from myjob_pipeline.models import Label, OccupationRecord, RelationRecord, SkillRecord

    def occupation(code, title, *alts):
        labels = (Label("en", title, True), *(Label("en", a) for a in alts))
        return OccupationRecord("onet", code, title, labels=labels)

    occupations = [
        occupation("15-2051.00", "Data Scientists", "ML Scientist"),
        occupation("15-9999.00", "Systems Analysts", "IT Analyst"),
        occupation("11-0000.00", "Odd Job"),
        occupation("99-0000.00", "Unmapped Job"),
    ]
    skills = [
        SkillRecord("onet", "tech:python", "Python", "tool"),
        SkillRecord("onet", "2.A.1.a", "Reading Comprehension", "skill"),
    ]
    relations = [
        RelationRecord("onet", "15-2051.00", "tech:python", "optional", 0.8),
        RelationRecord("onet", "15-2051.00", "2.A.1.a", "essential", 0.75),
        RelationRecord("onet", "15-9999.00", "tech:python", "optional", 0.5),
        RelationRecord("onet", "15-9999.00", "2.A.1.a", "optional", 0.25),
        RelationRecord("onet", "99-0000.00", "tech:python", "optional", 0.5),
    ]
    return occupations, skills, relations


def build_with_onet():
    unifier = unify.Unifier()
    unifier.add_esco(
        unify.parse_isco_groups(FIXTURES),
        esco.parse_occupations(FIXTURES),
        esco.parse_skills(FIXTURES),
        esco.parse_relations(FIXTURES),
    )
    counts = unifier.add_onet(*onet_records(), unify.parse_crosswalk(CROSSWALK))
    return unifier.out, counts


def test_crosswalk_skips_metadata_and_reads_isco_targets():
    rows = unify.parse_crosswalk(CROSSWALK)
    assert len(rows) == 4
    assert rows[2] == unify.CrosswalkRow("15-9999.00", "2511", "exactISCO", is_isco=True)


def test_onet_close_match_carries_scaled_skills_but_not_titles():
    out, counts = build_with_onet()
    assert counts["merged"] == 2 and counts["added"] == 2
    # skl_000003 = Reading Comprehension, skl_000004 = Python (after the two ESCO skills)
    assert ("occ_000001", "skl_000004", 0.64, "optional", "onet") in out.links
    assert ("occ_000001", "skl_000003", 0.6, "essential", "onet") in out.links
    assert not [a for a in out.aliases if a[1] == "occ_000001" and a[4] == "onet-match"]


def test_onet_exact_isco_match_adds_titles_and_drops_unimportant_general_skills():
    out, _ = build_with_onet()
    assert ("occupation", "isco_2511", "en", "IT Analyst", "onet-match", "15-9999.00") in out.aliases
    isco_links = [l for l in out.links if l[0] == "isco_2511"]
    assert isco_links == [("isco_2511", "skl_000004", 0.5, "optional", "onet")]


def test_unmatched_onet_occupations_become_their_own_nodes():
    out, _ = build_with_onet()
    by_name = {o[1]: o for o in out.occupations}
    # Only a narrow match: own node, placed nowhere because the fixture's project manager has no ISCO group.
    assert by_name["Odd Job"][0] == "occ_000003" and by_name["Odd Job"][4] is None
    assert by_name["Unmapped Job"][0] == "occ_000004"
    assert ("occ_000004", "skl_000004", 0.5, "optional", "onet") in out.links
    assert "Data Scientists" not in by_name


def test_onet_skill_with_an_esco_name_reuses_the_esco_skill():
    from myjob_pipeline.models import OccupationRecord, RelationRecord, SkillRecord

    unifier = unify.Unifier()
    unifier.add_esco(
        unify.parse_isco_groups(FIXTURES),
        esco.parse_occupations(FIXTURES),
        esco.parse_skills(FIXTURES),  # skl_000002 is the ESCO knowledge "statistics"
        esco.parse_relations(FIXTURES),
    )
    counts = unifier.add_onet(
        [OccupationRecord("onet", "99-0000.00", "Unmapped Job")],
        [SkillRecord("onet", "tech:statistics", "Statistics (software)", "tool")],
        [RelationRecord("onet", "99-0000.00", "tech:statistics", "optional", 0.5)],
        [],
    )
    out = unifier.out
    assert counts["skills_merged"] == 1
    assert len(out.skills) == 2  # nothing new
    assert out.links[-1] == ("occ_000003", "skl_000002", 0.5, "optional", "onet")


def test_normalise_label():
    assert unify.normalise_label("Ruby (computer programming)") == "ruby"
    assert unify.normalise_label("Objective-C") == unify.normalise_label("Objective C")
    assert unify.normalise_label("C++") != unify.normalise_label("C#")
