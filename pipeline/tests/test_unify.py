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
