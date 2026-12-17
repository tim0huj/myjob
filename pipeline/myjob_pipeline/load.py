"""Loads a taxonomy download into the source_record table.

    python -m myjob_pipeline.load esco --dir data/esco --version 1.2.1 --lang en
    python -m myjob_pipeline.load onet --dir data/onet --version 31.1

The database is taken from the DATABASE_URL environment variable.
"""

import argparse
import dataclasses
import json
import os
from collections.abc import Iterable
from pathlib import Path

from . import esco, onet
from .models import OccupationRecord, RelationRecord, SkillRecord

Record = OccupationRecord | SkillRecord | RelationRecord

_INSERT = """
    INSERT INTO source_record (source, version, kind, source_code, raw)
    VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT (source, version, kind, source_code) DO UPDATE SET raw = EXCLUDED.raw
"""


def to_row(record: Record, version: str) -> tuple[str, str, str, str, str]:
    """One source_record row for a parsed record."""
    if isinstance(record, OccupationRecord):
        kind, code = "occupation", record.code
    elif isinstance(record, SkillRecord):
        kind, code = "skill", record.code
    else:
        kind, code = "relation", f"{record.occupation_code}|{record.skill_code}"
    raw = json.dumps(dataclasses.asdict(record), ensure_ascii=False)
    return record.source, version, kind, code, raw


def collect(source: str, directory: Path, lang: str) -> list[Record]:
    if source == "esco":
        return [
            *esco.parse_occupations(directory, lang),
            *esco.parse_skills(directory, lang),
            *esco.parse_relations(directory, lang),
        ]
    if source == "onet":
        skills, relations = onet.parse_skills_and_relations(directory)
        return [*onet.parse_occupations(directory), *skills, *relations]
    raise ValueError(f"unknown source: {source}")


def write(conn, records: Iterable[Record], version: str) -> int:
    rows = [to_row(r, version) for r in records]
    with conn.cursor() as cur:
        cur.executemany(_INSERT, rows)
    conn.commit()
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", choices=["esco", "onet"])
    parser.add_argument("--dir", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--lang", default="en", help="ESCO only")
    parser.add_argument("--dry-run", action="store_true", help="parse and count, write nothing")
    args = parser.parse_args()

    records = collect(args.source, args.dir, args.lang)
    counts: dict[str, int] = {}
    for record in records:
        counts[type(record).__name__] = counts.get(type(record).__name__, 0) + 1
    print(f"{args.source} {args.version}: {counts}")
    if args.dry_run:
        return

    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        print(f"wrote {write(conn, records, args.version)} rows to source_record")


if __name__ == "__main__":
    main()
