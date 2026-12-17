"""A map snapshot: one complete build of the map as files, with a content hash.

A snapshot is a folder with one gzipped CSV per table and a manifest.json. The
database is always filled from a snapshot, and each published snapshot is kept as a
release, so any version can be put back exactly as it was.
"""

import csv
import gzip
import hashlib
import io
import json
from dataclasses import dataclass, field
from pathlib import Path

FORMAT = 1

# Table -> columns, in file order. Columns named in _NUMBERS are read back as numbers.
TABLES: dict[str, tuple[str, ...]] = {
    "occupations": ("id", "name_en", "description", "isco_code", "parent_id"),
    "skill_groups": ("id", "name_en", "description", "code", "parent_id", "source"),
    "skills": ("id", "name_en", "description", "kind", "group_id"),
    "aliases": ("target_type", "target_id", "lang", "label", "source", "source_code"),
    "occupation_skills": ("occupation_id", "skill_id", "weight", "relation", "source"),
    "skill_merges": ("source", "source_code", "name", "skill_id", "method", "score"),
    "edges": ("kind", "from_id", "to_id", "weight", "sources"),
    "positions": ("id", "x", "y"),
}
# Tables added after the first snapshots were made. A snapshot without one is still
# valid: the table reads as empty, and an empty one leaves the content hash as it was.
OPTIONAL = {"positions"}
_NUMBERS = {"weight", "score", "x", "y"}


@dataclass
class Snapshot:
    tables: dict[str, list[tuple]]
    manifest: dict = field(default_factory=dict)


def _encode(table: str, rows: list[tuple]) -> bytes:
    """The table as CSV text, rows sorted, so the same content always gives the same bytes."""
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(TABLES[table])
    for row in sorted(rows, key=lambda r: tuple("" if v is None else str(v) for v in r)):
        writer.writerow(["" if v is None else v for v in row])
    return buffer.getvalue().encode("utf-8")


def content_hash(tables: dict[str, list[tuple]]) -> str:
    digest = hashlib.sha256()
    for table in TABLES:
        if table in OPTIONAL and not tables.get(table):
            continue
        digest.update(table.encode())
        digest.update(hashlib.sha256(_encode(table, tables[table])).digest())
    return digest.hexdigest()


def write(snapshot: Snapshot, directory: Path) -> dict:
    """Writes the snapshot and returns its manifest (with content_hash and counts filled in)."""
    directory.mkdir(parents=True, exist_ok=True)
    snapshot.tables = {**{table: [] for table in OPTIONAL}, **snapshot.tables}
    for table in TABLES:
        with (directory / f"{table}.csv.gz").open("wb") as raw:
            # mtime=0 keeps the compressed bytes the same from run to run.
            with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as f:
                f.write(_encode(table, snapshot.tables[table]))
    manifest = {
        "format": FORMAT,
        **snapshot.manifest,
        "content_hash": content_hash(snapshot.tables),
        "counts": {table: len(snapshot.tables[table]) for table in TABLES},
    }
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def read(directory: Path) -> Snapshot:
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("format") != FORMAT:
        raise ValueError(f"snapshot format {manifest.get('format')!r} is not supported (expected {FORMAT})")
    tables: dict[str, list[tuple]] = {}
    for table, columns in TABLES.items():
        if table in OPTIONAL and not (directory / f"{table}.csv.gz").exists():
            tables[table] = []
            continue
        with gzip.open(directory / f"{table}.csv.gz", "rt", encoding="utf-8", newline="") as f:
            reader = csv.reader(f)
            if tuple(next(reader)) != columns:
                raise ValueError(f"{table}.csv.gz does not have the expected columns")
            tables[table] = [
                tuple((float(v) if c in _NUMBERS else v) if v != "" else None for c, v in zip(columns, row))
                for row in reader
            ]
    if content_hash(tables) != manifest["content_hash"]:
        raise ValueError("snapshot files do not match the content hash in manifest.json")
    return Snapshot(tables, manifest)
