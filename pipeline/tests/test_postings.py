import datetime as dt

from myjob_pipeline import usajobs
from myjob_pipeline.postings import (
    OccupationMatcher,
    Posting,
    SeriesMatcher,
    SkillMatcher,
    onet_occupations,
    clean_text,
    count_month,
    month_file,
    read_month,
    title_keys,
    write_month,
)
from myjob_pipeline.vectors import HASH, Vectors

OCCUPATIONS = [
    ("occ_1", "data analyst", True),
    ("occ_1", "data analysts", False),
    ("occ_2", "registered nurse", True),
    ("occ_2", "nurse", False),
    ("occ_3", "nurse assistant", True),
    ("occ_3", "nurse", False),
    ("occ_4", "ICT security specialist", True),
]

SKILLS = [
    ("skl_sql", "SQL", "knowledge", True),
    ("skl_tableau", "Tableau", "tool", True),
    ("skl_access", "Access", "tool", True),
    ("skl_pm", "project management", "knowledge", True),
    ("skl_pm2", "manage projects", "skill", True),
    ("skl_pm2", "project management", "skill", False),
    ("skl_acc", "accounting", "knowledge", True),
    ("skl_comm", "communication", "skill", True),
    ("skl_sheets", "use spreadsheets software", "skill", True),
    ("skl_sheets", "MS Excel", "skill", False),
    ("skl_docs", "provide technical documentation", "skill", True),
    ("skl_docs", "provide documents", "skill", False),
    ("skl_act", "Act!", "tool", True),
    ("skl_gas", "natural gas", "knowledge", True),
    ("skl_gas", "NG", "knowledge", False),
    ("skl_science", "Science", "skill", True),
]


def test_html_becomes_lines_of_plain_text():
    assert clean_text("<p>Builds&nbsp;reports.</p><ul><li>SQL</li><li>R &amp; D</li></ul>") == "Builds reports.\nSQL\nR & D"


def test_title_is_looked_up_as_written_and_without_rank_words():
    assert title_keys("Supervisory Data Analyst (Recent Graduate)") == ["supervisory data analyst", "data analyst"]
    assert title_keys("Nurse - GS-9") == ["nurse gs 9", "nurse"]


def test_title_matches_a_label_but_not_one_shared_by_two_occupations():
    found = OccupationMatcher(OCCUPATIONS).match(["Lead Data Analyst", "Nurse", "Registered Nurse (ICU)", "Chaplain"])
    assert found["Lead Data Analyst"].occupation_id == "occ_1"
    assert found["Registered Nurse (ICU)"].occupation_id == "occ_2"
    assert "Nurse" not in found and "Chaplain" not in found


def test_title_without_a_label_takes_the_closest_name_above_the_bar():
    matcher = OccupationMatcher(OCCUPATIONS, Vectors(HASH), bar=0.6)
    found = matcher.match(["ICT Security Specialists", "Park Ranger"])
    assert (found["ICT Security Specialists"].occupation_id, found["ICT Security Specialists"].method) == ("occ_4", "meaning")
    assert "Park Ranger" not in found


def test_skills_are_found_by_name_only_where_the_name_is_unmistakable():
    find = SkillMatcher(SKILLS).find
    text = "Writes SQL queries and builds dashboards in Tableau.\nAccess to classified systems is required.\nTableau"
    assert find(text) == {"skl_sql", "skl_tableau"}
    # the phrase is the own name of one skill and only another label of the other
    assert find("Experience in Project Management and accounting; strong communication") == {"skl_pm", "skl_acc"}
    assert find("Must use spreadsheet software daily") == {"skl_sheets"}
    assert find("sql") == set()
    # other labels count only when written like a product; loose paraphrases do not
    assert find("Builds reports in MS Excel and must provide documents") == {"skl_sheets"}
    assert find("Managing programs under the Authorization Act of the National Guard (NG). Science degree") == set()


def posting(number, title, text="", day=3):
    return Posting("usajobs", str(number), title, dt.date(2026, 11, day), text=text)


def test_month_is_counted_per_occupation_and_skill():
    rows = [
        posting(1, "Data Analyst", "Writes SQL."),
        posting(2, "Senior Data Analyst", "Writes SQL and knows accounting."),
        posting(3, "Chaplain", "Knows accounting."),
    ]
    stats = count_month("usajobs", "2026-11", rows, OccupationMatcher(OCCUPATIONS), SkillMatcher(SKILLS))
    assert (stats.postings, stats.with_occupation, stats.with_skills) == (3, 2, 3)
    assert stats.occupations == {"occ_1": 2}
    assert stats.pairs == {("occ_1", "skl_sql"): 2, ("occ_1", "skl_acc"): 1, ("", "skl_acc"): 1}
    assert stats.titles["chaplain"][:2] == ["Chaplain", 1] and stats.titles["chaplain"][2] is None


class Row:
    def __init__(self, onet_code, target, match, is_isco=False):
        self.onet_code, self.target, self.match, self.is_isco = onet_code, target, match, is_isco


def series_matcher():
    aliases = [("occ_1", "esco", "uri:analyst"), ("occ_9", "esco", "uri:consultant"), ("occ_2", "onet-match", "29-1141.00"), ("occ_7", "onet", "33-3012.00")]
    crosswalk = [Row("13-1111.00", "uri:consultant", "closeMatch"), Row("13-1111.00", "uri:analyst", "exactMatch")]
    onet = onet_occupations(aliases, crosswalk)
    assert onet == {"13-1111.00": ["occ_1", "occ_9"], "29-1141.00": ["occ_2"], "33-3012.00": ["occ_7"]}
    table = [("0343", "MANAGEMENT AND PROGRAM ANALYSIS", "13-1111"), ("0610", "NURSING", "29-1141"),
             ("0007", "CORRECTIONAL OFFICER", "33-3010"), ("0301", "MISCELLANEOUS ADMINISTRATION", "13-1199"), ("0023", "RECREATION", "39-YYYY")]
    return SeriesMatcher(table, onet)


def test_series_gives_an_occupation_only_for_one_exact_code():
    series = series_matcher()
    assert len(series) == 2
    assert series.match(("0343",)).occupation_id == "occ_1" and series.match(("0343",)).method == "series"
    assert series.match(("0007",)) is None and series.match(("0301",)) is None
    assert series.match(("0343", "0610")) is None  # a posting open to several series


def test_series_is_used_when_the_title_has_no_label():
    rows = [
        Posting("usajobs", "1", "Program Analyst", dt.date(2026, 11, 3), codes=("0343",)),
        Posting("usajobs", "2", "Registered Nurse", dt.date(2026, 11, 3), codes=("0343",)),
        Posting("usajobs", "3", "Program Analyst", dt.date(2026, 11, 3), codes=("9999",)),
    ]
    stats = count_month("usajobs", "2026-11", rows, OccupationMatcher(OCCUPATIONS), SkillMatcher(SKILLS), series_matcher())
    assert stats.occupations == {"occ_1": 1, "occ_2": 1}  # the nurse keeps the occupation its title names
    assert stats.titles["program analyst"][2].method == "series"


def test_monthly_file_reads_back_and_is_the_same_for_the_same_postings(tmp_path):
    rows = [posting(2, "B", "text"), posting(1, "A")]
    path = month_file(tmp_path, "usajobs", "2026-11")
    assert write_month(path, rows) == 2
    first = path.read_bytes()
    assert [p.source_id for p in read_month(path)] == ["1", "2"]
    write_month(path, reversed(rows))
    assert path.read_bytes() == first


def fake_usajobs(url):
    """Two pages of the listing and one of the texts, in the shapes the API documents."""
    if "announcementtext" in url:
        return {
            "paging": {"metadata": {"totalCount": 1, "pageSize": 1000, "continuationToken": None}, "next": None},
            "data": [{"usajobsControlNumber": 11, "duties": "<p>Writes SQL. The Office of Personnel Management decides.</p>", "howToApply": "Send a resume."}],
        }
    if "continuationtoken=abc" in url:
        return {"paging": {"metadata": {"continuationToken": None}}, "data": [
            {"usajobsControlNumber": 12, "positionTitle": "Nurse", "positionOpenDate": "2026-11-02T00:00:00",
             "hiringAgencyName": "Veterans Health Administration", "jobCategories": [{"series": "0610"}]},
        ]}
    return {
        "paging": {"metadata": {"continuationToken": "abc"}, "next": "/api/historicjoa?continuationtoken=abc"},
        "data": [
            {"usajobsControlNumber": 11, "positionTitle": "Data Analyst", "positionOpenDate": "2026-11-01",
             "positionCloseDate": "2026-11-15", "hiringAgencyName": "Census Bureau", "jobCategories": [{"series": "1530"}]},
            {"usajobsControlNumber": 13, "positionTitle": "", "positionOpenDate": "2026-11-01"},
        ],
    }


def test_usajobs_pages_are_followed_and_texts_joined():
    found = list(usajobs.collect(dt.date(2026, 11, 1), dt.date(2026, 11, 2), fetch=fake_usajobs, pause=0))
    assert [(p.source_id, p.title, p.codes) for p in found] == [("11", "Data Analyst", ("1530",)), ("12", "Nurse", ("0610",))]
    assert found[0].text.split(" The ")[0] == "Writes SQL." and found[0].closed == dt.date(2026, 11, 15)
    assert found[0].url == "https://www.usajobs.gov/job/11" and found[1].text == ""
