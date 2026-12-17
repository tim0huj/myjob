"""Parser for the ESCO classification CSV download (esco.ec.europa.eu, "Download").

A download for language XX contains occupations_XX.csv, skills_XX.csv and
occupationSkillRelations_XX.csv. Concept URIs are the same in every language, so
additional languages only add labels.
"""

import csv
from dataclasses import dataclass
from collections.abc import Iterator
from pathlib import Path

from .models import Label, OccupationRecord, RelationRecord, SkillRecord

SOURCE = "esco"

# Starting weights from the plan: essential skills 1.0, optional skills 0.5.
RELATION_WEIGHT = {"essential": 1.0, "optional": 0.5}

_SKILL_KIND = {
    "knowledge": "knowledge",
    "skill/competence": "skill",
    "attitude": "attitude",
}


def _rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open(newline="", encoding="utf-8-sig") as f:
        yield from csv.DictReader(f)


def _concepts(path: Path) -> Iterator[dict[str, str]]:
    """Concept rows, once each: the published files repeat a few concepts."""
    seen: set[str] = set()
    for row in _rows(path):
        if row["conceptUri"] not in seen:
            seen.add(row["conceptUri"])
            yield row


def _labels(row: dict[str, str], lang: str) -> tuple[Label, ...]:
    labels = [Label(lang, row["preferredLabel"].strip(), preferred=True)]
    seen = {labels[0].text.lower()}
    for alt in (row.get("altLabels") or "").splitlines():
        alt = alt.strip()
        if alt and alt.lower() not in seen:
            seen.add(alt.lower())
            labels.append(Label(lang, alt))
    return tuple(labels)


def parse_occupations(directory: Path, lang: str = "en") -> Iterator[OccupationRecord]:
    for row in _concepts(directory / f"occupations_{lang}.csv"):
        yield OccupationRecord(
            source=SOURCE,
            code=row["conceptUri"],
            name=row["preferredLabel"].strip(),
            description=(row.get("description") or "").strip(),
            isco_code=(row.get("iscoGroup") or "").strip() or None,
            labels=_labels(row, lang),
        )


def parse_skills(directory: Path, lang: str = "en") -> Iterator[SkillRecord]:
    for row in _concepts(directory / f"skills_{lang}.csv"):
        skill_type = (row.get("skillType") or "").strip()
        yield SkillRecord(
            source=SOURCE,
            code=row["conceptUri"],
            name=row["preferredLabel"].strip(),
            kind=_SKILL_KIND.get(skill_type, "skill"),
            description=(row.get("description") or "").strip(),
            labels=_labels(row, lang),
        )


def parse_relations(directory: Path, lang: str = "en") -> Iterator[RelationRecord]:
    for row in _rows(directory / f"occupationSkillRelations_{lang}.csv"):
        relation = row["relationType"].strip()
        if relation not in RELATION_WEIGHT:
            raise ValueError(f"unknown ESCO relationType: {relation!r}")
        yield RelationRecord(
            source=SOURCE,
            occupation_code=row["occupationUri"],
            skill_code=row["skillUri"],
            relation=relation,
            weight=RELATION_WEIGHT[relation],
        )


@dataclass(frozen=True)
class SkillGroup:
    code: str  # the source's own id (URI)
    group_code: str  # "S1.2", "0611", "T"
    name: str
    description: str = ""


def parse_skill_groups(directory: Path, lang: str = "en") -> Iterator[SkillGroup]:
    """The groups of the ESCO skills hierarchy: skills (S), knowledge (ISCED-F), transversal (T), language (L)."""
    for row in _concepts(directory / f"skillGroups_{lang}.csv"):
        yield SkillGroup(
            code=row["conceptUri"],
            group_code=(row.get("code") or "").strip(),
            name=row["preferredLabel"].strip(),
            description=(row.get("description") or "").strip(),
        )


def parse_skill_broader(directory: Path, lang: str = "en") -> Iterator[tuple[str, str]]:
    """(narrower URI, broader URI) pairs between skills and skill groups. A concept can have several."""
    for row in _rows(directory / f"broaderRelationsSkillPillar_{lang}.csv"):
        yield row["conceptUri"], row["broaderUri"]


def parse_skill_relations(directory: Path, lang: str = "en") -> Iterator[tuple[str, str, str]]:
    """(skill URI, related skill URI, 'essential' | 'optional') links that ESCO publishes between skills."""
    for row in _rows(directory / f"skillSkillRelations_{lang}.csv"):
        yield row["originalSkillUri"], row["relatedSkillUri"], row["relationType"].strip()
