"""Parser for the O*NET database text download (onetcenter.org, tab-delimited files).

Files used: "Occupation Data.txt", "Skills.txt", "Knowledge.txt", "Technology Skills.txt".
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


def parse_occupations(directory: Path) -> Iterator[OccupationRecord]:
    for row in _rows(directory / "Occupation Data.txt"):
        title = row["Title"].strip()
        yield OccupationRecord(
            source=SOURCE,
            code=row["O*NET-SOC Code"],
            name=title,
            description=row["Description"].strip(),
            labels=(Label("en", title, preferred=True),),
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
        name = row["Example"].strip()
        code = f"tech:{name.lower()}"
        skills.setdefault(
            code,
            SkillRecord(
                SOURCE,
                code,
                name,
                "tool",
                description=row.get("Commodity Title", "").strip(),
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
    parts = [
        _parse_elements(directory / "Skills.txt", "skill"),
        _parse_elements(directory / "Knowledge.txt", "knowledge"),
        _parse_technology(directory / "Technology Skills.txt"),
    ]
    for part_skills, part_relations in parts:
        skills.update(part_skills)
        relations.extend(part_relations)
    return list(skills.values()), relations
