"""Parser for the O*NET database text download (onetcenter.org, tab-delimited files).

Database 31.0 and later split skills into "Essential Skills.txt", "Transferable Skills.txt"
and "Software Skills.txt"; earlier releases have "Skills.txt" and "Technology Skills.txt".
Both layouts are read. Other files used: "Occupation Data.txt", "Knowledge.txt" and,
for alternative job titles, "Job Titles.txt".
"""

import csv
from collections.abc import Iterator
from pathlib import Path

from .models import Label, OccupationRecord, RelationRecord, SkillRecord

SOURCE = "onet"

# O*NET rates importance (scale IM) from 1 to 5; 3 and above counts as essential.
_IMPORTANCE_MIN, _IMPORTANCE_MAX = 1.0, 5.0
_ESSENTIAL_FROM = 3.0
# Technology Skills carry no importance score; "hot"/"in demand" ones weigh more.
_TOOL_WEIGHT, _TOOL_WEIGHT_FLAGGED = 0.5, 0.8


def _rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open(newline="", encoding="utf-8-sig") as f:
        yield from csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE)


def _job_titles(directory: Path) -> dict[str, list[str]]:
    path = directory / "Job Titles.txt"
    titles: dict[str, list[str]] = {}
    if path.exists():
        for row in _rows(path):
            titles.setdefault(row["O*NET-SOC Code"], []).append(row["Job Title"].strip())
    return titles


def parse_occupations(directory: Path) -> Iterator[OccupationRecord]:
    job_titles = _job_titles(directory)
    for row in _rows(directory / "Occupation Data.txt"):
        code = row["O*NET-SOC Code"]
        title = row["Title"].strip()
        labels = [Label("en", title, preferred=True)]
        seen = {title.lower()}
        for alt in job_titles.get(code, []):
            if alt and alt.lower() not in seen:
                seen.add(alt.lower())
                labels.append(Label("en", alt))
        yield OccupationRecord(
            source=SOURCE,
            code=code,
            name=title,
            description=row["Description"].strip(),
            labels=tuple(labels),
        )


def _parse_elements(
    path: Path, kind: str
) -> tuple[dict[str, SkillRecord], list[RelationRecord]]:
    skills: dict[str, SkillRecord] = {}
    relations: list[RelationRecord] = []
    for row in _rows(path):
        if row["Scale ID"] != "IM":
            continue
        code = row["Element ID"]
        name = row["Element Name"].strip()
        skills.setdefault(
            code,
            SkillRecord(SOURCE, code, name, kind, labels=(Label("en", name, preferred=True),)),
        )
        importance = float(row["Data Value"])
        weight = (importance - _IMPORTANCE_MIN) / (_IMPORTANCE_MAX - _IMPORTANCE_MIN)
        relations.append(
            RelationRecord(
                source=SOURCE,
                occupation_code=row["O*NET-SOC Code"],
                skill_code=code,
                relation="essential" if importance >= _ESSENTIAL_FROM else "optional",
                weight=round(min(max(weight, 0.0), 1.0), 4),
            )
        )
    return skills, relations


def _parse_technology(path: Path) -> tuple[dict[str, SkillRecord], list[RelationRecord]]:
    skills: dict[str, SkillRecord] = {}
    relations: dict[tuple[str, str], RelationRecord] = {}
    for row in _rows(path):
        name = (row.get("Workplace Example") or row["Example"]).strip()
        code = f"tech:{name.lower()}"
        skills.setdefault(
            code,
            SkillRecord(
                SOURCE,
                code,
                name,
                "tool",
                description=(row.get("Element Name") or row.get("Commodity Title") or "").strip(),
                labels=(Label("en", name, preferred=True),),
            ),
        )
        flagged = row.get("Hot Technology") == "Y" or row.get("In Demand") == "Y"
        relations[(row["O*NET-SOC Code"], code)] = RelationRecord(
            source=SOURCE,
            occupation_code=row["O*NET-SOC Code"],
            skill_code=code,
            relation="optional",
            weight=_TOOL_WEIGHT_FLAGGED if flagged else _TOOL_WEIGHT,
        )
    return skills, list(relations.values())


def parse_skills_and_relations(
    directory: Path,
) -> tuple[list[SkillRecord], list[RelationRecord]]:
    """Returns every skill, knowledge area and tool, with its links to occupations."""
    skills: dict[str, SkillRecord] = {}
    relations: list[RelationRecord] = []
    if (directory / "Essential Skills.txt").exists():
        skill_files = ["Essential Skills.txt", "Transferable Skills.txt"]
        technology_file = "Software Skills.txt"
    else:
        skill_files = ["Skills.txt"]
        technology_file = "Technology Skills.txt"
    parts = [
        *(_parse_elements(directory / name, "skill") for name in skill_files),
        _parse_elements(directory / "Knowledge.txt", "knowledge"),
        _parse_technology(directory / technology_file),
    ]
    for part_skills, part_relations in parts:
        skills.update(part_skills)
        relations.extend(part_relations)
    return list(skills.values()), relations


# "Related Occupations.txt" ranks 20 related occupations for each one; the first
# ten are the primary tiers, and the rest ("Supplemental") are looser.
RELATED_TIER_WEIGHT = {"Primary-Short": 0.9, "Primary-Long": 0.8}


def parse_related_occupations(directory: Path) -> Iterator[tuple[str, str, float]]:
    """(O*NET code, related O*NET code, weight) for the primary tiers; nothing if the file is absent."""
    path = directory / "Related Occupations.txt"
    if not path.exists():
        return
    for row in _rows(path):
        weight = RELATED_TIER_WEIGHT.get(row["Relatedness Tier"])
        if weight:
            yield row["O*NET-SOC Code"], row["Related O*NET-SOC Code"], weight
