"""Builds the unified occupation and skill tables.

ESCO is the base. ISCO-08 groups become the upper levels of the occupation tree, ESCO
occupations hang under their ISCO unit group, and ESCO skills, labels and
occupation-skill links are copied in.

O*NET is merged onto that base with the official ESCO-O*NET crosswalk. An O*NET
occupation that matches an ESCO occupation exactly or closely adds its skills and
tools to that occupation; an exact match also adds its job titles as labels. An O*NET
occupation with no such match becomes an occupation of its own.

    python -m myjob_pipeline.unify --esco-dir data/esco --lang en \\
        --onet-dir data/onet --crosswalk data/onet_esco_crosswalk.csv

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

from . import esco, onet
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
    merges: list[tuple] = field(default_factory=list)  # source, source_code, name, skill_id, method, score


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


# How much of an O*NET occupation's skill weight carries over to the ESCO occupation
# it is matched with. Broader and narrower matches are too loose to carry skills.
MATCH_FACTOR = {"exactMatch": 1.0, "exactISCO": 1.0, "closeMatch": 0.8}
EXACT = {"exactMatch", "exactISCO"}
# Source name for O*NET labels attached to an occupation that another source owns.
MATCHED_SOURCE = "onet-match"
# O*NET rates the same 68 general skills for every occupation; only the ones it
# rates as important (weight 0.5 = importance 3 of 5) are worth linking.
MIN_GENERAL_SKILL_WEIGHT = 0.5



def normalise_label(text: str) -> str:
    """Lower case, without a trailing "(...)" qualifier or punctuation: "Ruby (computer programming)" -> "ruby"."""
    text = re.sub(r"\s*\([^)]*\)", "", text.lower())
    return re.sub(r"[^a-z0-9+#.]+", " ", text).strip()


_ISCO_URI = re.compile(r"/esco/isco/C(\d+)$")


@dataclass(frozen=True)
class CrosswalkRow:
    onet_code: str
    target: str  # ESCO occupation URI, or an ISCO code when is_isco
    match: str
    is_isco: bool = False


def parse_crosswalk(path: Path) -> list[CrosswalkRow]:
    """Reads the ESCO-O*NET crosswalk CSV, which starts with a block of metadata lines."""
    rows: list[CrosswalkRow] = []
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        for line in reader:
            if line and line[0] == "O*NET Id":
                break
        else:
            raise ValueError(f"no 'O*NET Id' header row in {path}")
        for line in reader:
            if not line or not line[0].strip():
                continue
            uri, match = line[3].strip(), line[6].strip()
            isco = _ISCO_URI.search(uri)
            rows.append(CrosswalkRow(line[0].strip(), isco.group(1) if isco else uri, match, bool(isco)))
    return rows


class Unifier:
    def __init__(
        self,
        existing_occupation_ids: Mapping[str, str] | None = None,
        existing_skill_ids: Mapping[str, str] | None = None,
    ):
        self.out = Unified()
        self._occupation_ids = _Ids("occ", existing_occupation_ids or {})
        self._skill_ids = _Ids("skl", existing_skill_ids or {})
        self._group_codes: set[str] = set()
        self._esco_occupation: dict[str, str] = {}  # ESCO URI -> unified id
        self._esco_isco: dict[str, str | None] = {}  # ESCO URI -> ISCO code
        self._aliases: set[tuple] = set()
        # Normalised ESCO preferred skill name -> unified id; None where two skills share a name.
        self._esco_skill_by_name: dict[str, str | None] = {}
        # Source code -> unified id, for every skill and for the O*NET occupations
        # (an O*NET occupation can stand for several unified occupations).
        self.skill_ids: dict[str, str] = {}
        self.onet_occupation_ids: dict[str, list[str]] = {}

    def _alias(self, target_type: str, target_id: str, lang: str, label: str, source: str, code: str) -> None:
        key = (target_type, target_id, lang, label, source)
        if key not in self._aliases:
            self._aliases.add(key)
            self.out.aliases.append((*key, code))

    def add_esco(
        self,
        groups: Iterable[IscoGroup],
        occupations: Iterable[OccupationRecord],
        skills: Iterable[SkillRecord],
        relations: Iterable[RelationRecord],
    ) -> None:
        out = self.out
        for group in sorted(groups, key=lambda g: (len(g.code), g.code)):  # parents before children
            self._group_codes.add(group.code)
            parent = isco_id(group.code[:-1]) if len(group.code) > 1 else None
            out.occupations.append((isco_id(group.code), group.name, group.description, group.code, parent))
            self._alias("occupation", isco_id(group.code), "en", group.name, "isco", group.code)

        for record in sorted(occupations, key=lambda r: r.code):
            new_id = self._occupation_ids.get(record.code)
            self._esco_occupation[record.code] = new_id
            self._esco_isco[record.code] = record.isco_code
            parent = isco_id(record.isco_code) if record.isco_code in self._group_codes else None
            out.occupations.append((new_id, record.name, record.description, record.isco_code, parent))
            for label in record.labels:
                self._alias("occupation", new_id, label.lang, label.text, record.source, record.code)

        skill_by_code: dict[str, str] = {}
        for record in sorted(skills, key=lambda r: r.code):
            new_id = self._skill_ids.get(record.code)
            skill_by_code[record.code] = self.skill_ids[record.code] = new_id
            name = normalise_label(record.name)
            self._esco_skill_by_name[name] = None if name in self._esco_skill_by_name else new_id
            out.skills.append((new_id, record.name, record.description, record.kind))
            for label in record.labels:
                self._alias("skill", new_id, label.lang, label.text, record.source, record.code)

        for relation in relations:
            occupation_id = self._esco_occupation.get(relation.occupation_code)
            skill_id = skill_by_code.get(relation.skill_code)
            if occupation_id and skill_id:
                out.links.append((occupation_id, skill_id, relation.weight, relation.relation, relation.source))

    def add_onet(
        self,
        occupations: Iterable[OccupationRecord],
        skills: Iterable[SkillRecord],
        relations: Iterable[RelationRecord],
        crosswalk: Iterable[CrosswalkRow],
        duplicates: Mapping[str, tuple[str, str, float]] | None = None,
    ) -> dict[str, int]:
        """Merges O*NET onto the ESCO base. Returns counts for the run log.

        duplicates: O*NET skill code -> (ESCO skill code, method, score) for the O*NET
        skills that are the same as an ESCO skill (see dedupe.py). Without it, only
        skills with the same name are merged.
        """
        out = self.out
        # O*NET code -> [(unified occupation id, match factor, exact?)], and a fallback ISCO parent.
        targets: dict[str, dict[str, tuple[float, bool]]] = {}
        fallback_isco: dict[str, str] = {}
        for row in crosswalk:
            if row.is_isco:
                target_id = isco_id(row.target) if row.target in self._group_codes else None
                isco_code = row.target if target_id else None
            else:
                target_id = self._esco_occupation.get(row.target)
                isco_code = self._esco_isco.get(row.target)
            if isco_code in self._group_codes:
                fallback_isco.setdefault(row.onet_code, isco_code)
            factor = MATCH_FACTOR.get(row.match)
            if target_id and factor:
                best = targets.setdefault(row.onet_code, {})
                previous = best.get(target_id, (0.0, False))
                best[target_id] = (max(previous[0], factor), previous[1] or row.match in EXACT)

        counts = {"merged": 0, "added": 0}
        for record in sorted(occupations, key=lambda r: r.code):
            matched = targets.get(record.code)
            if matched:
                counts["merged"] += 1
                for target_id, (_, exact) in matched.items():
                    if exact:
                        for label in record.labels:
                            self._alias("occupation", target_id, label.lang, label.text, MATCHED_SOURCE, record.code)
                continue
            counts["added"] += 1
            new_id = self._occupation_ids.get(record.code)
            targets[record.code] = {new_id: (1.0, True)}
            isco_code = fallback_isco.get(record.code)
            parent = isco_id(isco_code) if isco_code else None
            out.occupations.append((new_id, record.name, record.description, isco_code, parent))
            for label in record.labels:
                self._alias("occupation", new_id, label.lang, label.text, record.source, record.code)

        skill_by_code: dict[str, tuple[str, str]] = {}
        counts["skills_merged"] = 0
        for record in sorted(skills, key=lambda r: r.code):
            if duplicates is None:
                same = self._esco_skill_by_name.get(normalise_label(record.name))
                method, score = "name", 1.0
            else:
                esco_code, method, score = duplicates.get(record.code, (None, "", 0.0))
                same = self.skill_ids.get(esco_code) if esco_code else None
            if same:  # ESCO already has this skill: reuse it
                counts["skills_merged"] += 1
                skill_by_code[record.code] = (same, record.kind)
                out.merges.append((record.source, record.code, record.name, same, method, score))
                for label in record.labels:
                    self._alias("skill", same, label.lang, label.text, MATCHED_SOURCE, record.code)
                continue
            new_id = self._skill_ids.get(record.code)
            skill_by_code[record.code] = (new_id, record.kind)
            self.skill_ids[record.code] = new_id
            out.skills.append((new_id, record.name, record.description, record.kind))
            for label in record.labels:
                self._alias("skill", new_id, label.lang, label.text, record.source, record.code)

        self.onet_occupation_ids = {
            code: sorted(t for t, (_, exact) in matched.items() if exact) for code, matched in targets.items()
        }
        links: dict[tuple[str, str], tuple[float, str]] = {}
        for relation in relations:
            skill = skill_by_code.get(relation.skill_code)
            if not skill:
                continue
            skill_id, kind = skill
            if kind != "tool" and relation.weight < MIN_GENERAL_SKILL_WEIGHT:
                continue
            for target_id, (factor, _) in targets.get(relation.occupation_code, {}).items():
                weight = round(relation.weight * factor, 4)
                if weight > links.get((target_id, skill_id), (0.0, ""))[0]:
                    links[(target_id, skill_id)] = (weight, relation.relation)
        for (target_id, skill_id), (weight, relation_kind) in links.items():
            out.links.append((target_id, skill_id, weight, relation_kind, onet.SOURCE))
        counts["links"] = len(links)
        return counts


def unify_esco(
    groups: Iterable[IscoGroup],
    occupations: Iterable[OccupationRecord],
    skills: Iterable[SkillRecord],
    relations: Iterable[RelationRecord],
    existing_occupation_ids: Mapping[str, str] | None = None,
    existing_skill_ids: Mapping[str, str] | None = None,
) -> Unified:
    unifier = Unifier(existing_occupation_ids, existing_skill_ids)
    unifier.add_esco(groups, occupations, skills, relations)
    return unifier.out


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


def existing_ids(conn, target_type: str) -> dict[str, str]:
    """Source code -> unified id for the items each source owns, from earlier runs."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT DISTINCT source_code, target_id FROM alias WHERE target_type = %s AND source IN (%s, %s)",
            (target_type, esco.SOURCE, onet.SOURCE),
        )
        return dict(cur.fetchall())


def write(conn, unified: Unified) -> dict[str, int]:
    """Replaces the unified tables with this build, in one transaction.

    The tables are derived entirely from the sources, so rows that this build no
    longer produces are removed. Ids survive because they were read before this call.
    """
    counts = {}
    with conn.cursor() as cur:
        for name in ("occupations", "skills"):
            cur.executemany(_SQL[name], getattr(unified, name))
        cur.execute("DELETE FROM occupation_skill")
        cur.execute("DELETE FROM alias")
        cur.execute("DELETE FROM skill WHERE id <> ALL(%s)", ([row[0] for row in unified.skills],))
        counts["skills_removed"] = cur.rowcount
        cur.execute("DELETE FROM occupation WHERE id <> ALL(%s)", ([row[0] for row in unified.occupations],))
        counts["occupations_removed"] = cur.rowcount
        for name in ("aliases", "links"):
            cur.executemany(_SQL[name], getattr(unified, name))
        for name in _SQL:
            counts[name] = len(getattr(unified, name))
    conn.commit()
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--esco-dir", type=Path, required=True)
    parser.add_argument("--lang", default="en")
    parser.add_argument("--onet-dir", type=Path)
    parser.add_argument("--crosswalk", type=Path, help="ESCO-O*NET crosswalk CSV; needed with --onet-dir")
    args = parser.parse_args()
    if args.onet_dir and not args.crosswalk:
        parser.error("--onet-dir needs --crosswalk")

    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        unifier = Unifier(existing_ids(conn, "occupation"), existing_ids(conn, "skill"))
        unifier.add_esco(
            parse_isco_groups(args.esco_dir, args.lang),
            esco.parse_occupations(args.esco_dir, args.lang),
            esco.parse_skills(args.esco_dir, args.lang),
            esco.parse_relations(args.esco_dir, args.lang),
        )
        if args.onet_dir:
            onet_skills, onet_relations = onet.parse_skills_and_relations(args.onet_dir)
            counts = unifier.add_onet(
                onet.parse_occupations(args.onet_dir),
                onet_skills,
                onet_relations,
                parse_crosswalk(args.crosswalk),
            )
            print(f"O*NET occupations: {counts}")
        print(f"unified: {write(conn, unifier.out)}")


if __name__ == "__main__":
    main()
