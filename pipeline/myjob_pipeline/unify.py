"""Builds the unified occupation and skill tables.

First pass: ESCO is the base. ISCO-08 groups become the upper levels of the occupation
tree, ESCO occupations hang under their ISCO unit group, and ESCO skills, labels and
occupation-skill links are copied in. Other sources are merged onto this base later.

    python -m myjob_pipeline.unify --esco-dir data/esco --lang en

Ids are stable across runs: an item that already has an id (looked up by its source
code in the alias table) keeps it, and new items get the next free number.
"""

import argparse
import csv
import os
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path

from . import esco
from .models import OccupationRecord, RelationRecord, SkillRecord


@dataclass(frozen=True)
class IscoGroup:
    code: str  # 1 to 4 digits
    name: str
    description: str = ""


@dataclass
class Unified:
    occupations: list[tuple] = field(default_factory=list)  # id, name_en, description, isco_code, parent_id
    skills: list[tuple] = field(default_factory=list)  # id, name_en, description, kind
    aliases: list[tuple] = field(default_factory=list)  # target_type, target_id, lang, label, source, source_code
    links: list[tuple] = field(default_factory=list)  # occupation_id, skill_id, weight, relation, source


def parse_isco_groups(directory: Path, lang: str = "en") -> list[IscoGroup]:
    with (directory / f"ISCOGroups_{lang}.csv").open(newline="", encoding="utf-8-sig") as f:
        return [
            IscoGroup(row["code"].strip(), row["preferredLabel"].strip(), (row.get("description") or "").strip())
            for row in csv.DictReader(f)
        ]


def isco_id(code: str) -> str:
    return f"isco_{code}"


class _Ids:
    """Hands out prefix_000001 style ids, reusing the ones already assigned."""

    def __init__(self, prefix: str, existing: Mapping[str, str]):
        self._prefix = prefix
        self._by_code = dict(existing)
        numbers = [int(m.group(1)) for v in existing.values() if (m := re.fullmatch(rf"{prefix}_(\d+)", v))]
        self._next = max(numbers, default=0) + 1

    def get(self, source_code: str) -> str:
        if source_code not in self._by_code:
            self._by_code[source_code] = f"{self._prefix}_{self._next:06d}"
            self._next += 1
        return self._by_code[source_code]


def unify_esco(
    groups: Iterable[IscoGroup],
    occupations: Iterable[OccupationRecord],
    skills: Iterable[SkillRecord],
    relations: Iterable[RelationRecord],
    existing_occupation_ids: Mapping[str, str] | None = None,
    existing_skill_ids: Mapping[str, str] | None = None,
) -> Unified:
    out = Unified()
    occupation_ids = _Ids("occ", existing_occupation_ids or {})
    skill_ids = _Ids("skl", existing_skill_ids or {})

    group_codes = set()
    for group in sorted(groups, key=lambda g: (len(g.code), g.code)):  # parents before children
        group_codes.add(group.code)
        parent = isco_id(group.code[:-1]) if len(group.code) > 1 else None
        out.occupations.append((isco_id(group.code), group.name, group.description, group.code, parent))
        out.aliases.append(("occupation", isco_id(group.code), "en", group.name, "isco", group.code))

    occupation_by_code: dict[str, str] = {}
    for record in sorted(occupations, key=lambda r: r.code):
        new_id = occupation_ids.get(record.code)
        occupation_by_code[record.code] = new_id
        parent = isco_id(record.isco_code) if record.isco_code in group_codes else None
        out.occupations.append((new_id, record.name, record.description, record.isco_code, parent))
        for label in record.labels:
            out.aliases.append(("occupation", new_id, label.lang, label.text, record.source, record.code))

    skill_by_code: dict[str, str] = {}
    for record in sorted(skills, key=lambda r: r.code):
        new_id = skill_ids.get(record.code)
        skill_by_code[record.code] = new_id
        out.skills.append((new_id, record.name, record.description, record.kind))
        for label in record.labels:
            out.aliases.append(("skill", new_id, label.lang, label.text, record.source, record.code))

    for relation in relations:
        occupation_id = occupation_by_code.get(relation.occupation_code)
        skill_id = skill_by_code.get(relation.skill_code)
        if occupation_id and skill_id:
            out.links.append((occupation_id, skill_id, relation.weight, relation.relation, relation.source))
    return out


_SQL = {
    "occupations": """
        INSERT INTO occupation (id, name_en, description, isco_code, parent_id) VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (id) DO UPDATE SET name_en = EXCLUDED.name_en, description = EXCLUDED.description,
            isco_code = EXCLUDED.isco_code, parent_id = EXCLUDED.parent_id""",
    "skills": """
        INSERT INTO skill (id, name_en, description, kind) VALUES (%s, %s, %s, %s)
        ON CONFLICT (id) DO UPDATE SET name_en = EXCLUDED.name_en, description = EXCLUDED.description,
            kind = EXCLUDED.kind""",
    "aliases": """
        INSERT INTO alias (target_type, target_id, lang, label, source, source_code) VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (target_type, target_id, lang, label, source) DO NOTHING""",
    "links": """
        INSERT INTO occupation_skill (occupation_id, skill_id, weight, relation, source) VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (occupation_id, skill_id, source) DO UPDATE SET weight = EXCLUDED.weight,
            relation = EXCLUDED.relation""",
}


def existing_ids(conn, target_type: str, source: str) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT DISTINCT source_code, target_id FROM alias WHERE target_type = %s AND source = %s",
            (target_type, source),
        )
        return dict(cur.fetchall())


def write(conn, unified: Unified) -> dict[str, int]:
    counts = {}
    with conn.cursor() as cur:
        for name, sql in _SQL.items():
            rows = getattr(unified, name)
            cur.executemany(sql, rows)
            counts[name] = len(rows)
    conn.commit()
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--esco-dir", type=Path, required=True)
    parser.add_argument("--lang", default="en")
    args = parser.parse_args()

    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        unified = unify_esco(
            parse_isco_groups(args.esco_dir, args.lang),
            esco.parse_occupations(args.esco_dir, args.lang),
            esco.parse_skills(args.esco_dir, args.lang),
            esco.parse_relations(args.esco_dir, args.lang),
            existing_ids(conn, "occupation", esco.SOURCE),
            existing_ids(conn, "skill", esco.SOURCE),
        )
        print(f"unified: {write(conn, unified)}")


if __name__ == "__main__":
    main()
