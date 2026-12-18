"""Builds the map as a snapshot, and publishes snapshots to the database as versions.

    python -m myjob_pipeline.mapbuild build --esco-dir data/esco --onet-dir data/onet \\
        --crosswalk data/onet_esco_crosswalk.csv --out data/map
    python -m myjob_pipeline.mapbuild publish --dir data/map
    python -m myjob_pipeline.mapbuild versions
    python -m myjob_pipeline.mapbuild notes --version 3

build reads the sources and writes a snapshot folder (see snapshot.py). With
DATABASE_URL set it keeps the ids already in use, reuses stored text vectors and
keeps every occupation where it already is on the map (layout.py); without it, it
still works, numbers everything from 1 and lays out the whole map.

publish loads a snapshot into the database as the next version. If the snapshot is
the same as the current version, nothing is written. If it would shrink the map a
lot, it refuses unless --force is given. To go back to an old version, publish that
version's snapshot again: it becomes a new version with the old content.
"""

import argparse
import datetime
import json
import os
import sys
from pathlib import Path

from . import connect, dedupe, esco, layout, onet, snapshot, unify
from .vectors import HASH, MODEL, Vectors

# publish refuses a snapshot in which one of these tables lost more than this share of its rows.
GUARDED_TABLES = ("occupations", "skills", "occupation_skills", "aliases")
MAX_SHRINK = 0.10


def _load_vector_cache(conn, model: str) -> dict[str, bytes]:
    with conn.cursor() as cur:
        cur.execute("SELECT text_hash, vector FROM text_vector WHERE model = %s", (model,))
        return {key: bytes(value) for key, value in cur.fetchall()}


def _save_vector_cache(conn, vectors: Vectors) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO text_vector (model, text_hash, vector) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
            [(vectors.name, key, value) for key, value in sorted(vectors.new.items())],
        )
    conn.commit()


def _existing_positions(conn) -> dict[str, tuple[float, float]]:
    """Where the occupations are on the current map. A build keeps these, so pins stay where they were put."""
    with conn.cursor() as cur:
        cur.execute("SELECT id, map_x, map_y FROM occupation WHERE map_x IS NOT NULL AND map_y IS NOT NULL")
        return {i: (x, y) for i, x, y in cur.fetchall() if not layout.is_group(i)}


def build(args: argparse.Namespace) -> None:
    conn = None
    if os.environ.get("DATABASE_URL"):
        import psycopg

        conn = psycopg.connect(os.environ["DATABASE_URL"])
    model = MODEL if args.vectors == "model" else HASH
    vectors = Vectors(model, _load_vector_cache(conn, model) if conn else None)
    unifier = unify.Unifier(
        unify.existing_ids(conn, "occupation") if conn else None,
        unify.existing_ids(conn, "skill") if conn else None,
    )

    esco_skills = list(esco.parse_skills(args.esco_dir, args.lang))
    unifier.add_esco(
        unify.parse_isco_groups(args.esco_dir, args.lang),
        esco.parse_occupations(args.esco_dir, args.lang),
        esco_skills,
        esco.parse_relations(args.esco_dir, args.lang),
    )
    onet_skills, example_of, onet_related = [], {}, []
    if args.onet_dir:
        onet_skills, onet_relations = onet.parse_skills_and_relations(args.onet_dir)
        found = dedupe.find_duplicates(esco_skills, onet_skills, vectors)
        example_of = found.parents
        counts = unifier.add_onet(
            onet.parse_occupations(args.onet_dir),
            onet_skills,
            onet_relations,
            unify.parse_crosswalk(args.crosswalk),
            {code: (m.esco_code, m.method, m.score) for code, m in found.merges.items()},
        )
        onet_related = list(onet.parse_related_occupations(args.onet_dir))
        print(f"O*NET: {counts}")
        _print_duplicates(found, esco_skills, onet_skills)

    unified = unifier.out
    connected = connect.connect(
        unified,
        unifier.skill_ids,
        vectors,
        groups=list(esco.parse_skill_groups(args.esco_dir, args.lang)),
        broader=esco.parse_skill_broader(args.esco_dir, args.lang),
        esco_relations=esco.parse_skill_relations(args.esco_dir, args.lang),
        onet_skills=onet_skills,
        example_of=example_of,
        onet_related=onet_related,
        onet_occupation_ids=unifier.onet_occupation_ids,
    )
    existing = {}
    if conn:
        _save_vector_cache(conn, vectors)
        if not args.relayout:
            existing = _existing_positions(conn)
        conn.close()
    positions = layout.layout(unified.occupations, connected.edges, unified.links, existing)
    kept = sum(1 for row in positions if row[0] in existing)
    print(f"positions: {len(positions)} ({kept} occupations kept where they were)")

    sources = {"esco": args.esco_version}
    if args.onet_dir:
        sources["onet"] = args.onet_version
    manifest = snapshot.write(
        snapshot.Snapshot(
            {
                "occupations": unified.occupations,
                "skill_groups": connected.groups,
                "skills": [(*row, connected.skill_group.get(row[0])) for row in unified.skills],
                "aliases": unified.aliases,
                "occupation_skills": unified.links,
                "skill_merges": unified.merges,
                "edges": connected.edges,
                "positions": positions,
            },
            {
                "built_at": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"),
                "git_sha": os.environ.get("GITHUB_SHA", ""),
                "sources": sources,
                "params": {
                    "vectors": model,
                    "same_as_label": dedupe.SAME_AS_LABEL,
                    "same_by_meaning": dedupe.SAME_BY_MEANING,
                    "together": [
                        connect.TOGETHER_MIN,
                        connect.TOGETHER_SHARED_MIN,
                        connect.TOGETHER_PER_SKILL,
                        connect.TOGETHER_MAX_SHARE,
                    ],
                    "meaning": [connect.MEANING_MIN, connect.MEANING_PER_SKILL],
                    "profile": [connect.PROFILE_MIN, connect.PROFILE_PER_OCCUPATION],
                    "layout": [layout.LIKE_SKILLS, *layout.LIKE_TREE, layout.LIKE_EDGE, layout.PERPLEXITY, layout.MIN_GAP],
                },
            },
        ),
        args.out,
    )
    by_kind: dict[str, int] = {}
    for kind, *_ in connected.edges:
        by_kind[kind] = by_kind.get(kind, 0) + 1
    ungrouped = sum(1 for row in unified.skills if row[0] not in connected.skill_group)
    print(f"snapshot {manifest['content_hash'][:12]} in {args.out}: {manifest['counts']}")
    print(f"edges by kind: {by_kind}; skills without a group: {ungrouped}; new text vectors: {len(vectors.new)}")


def _print_duplicates(found: dedupe.Deduped, esco_skills, onet_skills) -> None:
    """Lists what was merged, so the rules can be checked by reading the run log."""
    esco_name = {s.code: s.name for s in esco_skills}
    onet_name = {s.code: s.name for s in onet_skills}
    by_method: dict[str, list[dedupe.Match]] = {}
    for match in found.merges.values():
        by_method.setdefault(match.method, []).append(match)
    print(f"duplicates: { {m: len(v) for m, v in sorted(by_method.items())} }, examples of an ESCO skill: {len(found.parents)}")
    for method in ("label", "meaning"):
        for match in sorted(by_method.get(method, []), key=lambda m: (m.score, m.onet_code)):
            print(f"  merged by {method} {match.score:.2f}: {onet_name[match.onet_code]!r} -> {esco_name[match.esco_code]!r}")
    for code, parent in sorted(found.parents.items()):
        print(f"  example: {onet_name[code]!r} under {esco_name[parent]!r}")
    for score, onet_label, esco_label in found.near_misses[:60]:
        print(f"  not merged {score:.2f}: {onet_label!r} / {esco_label!r}")


_COPY = {
    "aliases": "alias (target_type, target_id, lang, label, source, source_code)",
    "occupation_skills": "occupation_skill (occupation_id, skill_id, weight, relation, source)",
    "skill_groups": "skill_group (id, name_en, description, code, parent_id, source)",
    "skill_merges": "skill_merge (source, source_code, name, skill_id, method, score)",
    "edges": "map_edge (kind, from_id, to_id, weight, sources)",
}


def _current(cur) -> tuple[int, str, dict] | None:
    cur.execute("SELECT version, content_hash, counts FROM map_version WHERE is_current")
    return cur.fetchone()


def _changes(cur, tables: dict[str, list[tuple]]) -> dict:
    """What this snapshot adds to and removes from the database, by table."""
    changes: dict[str, dict] = {}
    for table, name in (("occupations", "occupation"), ("skills", "skill"), ("skill_groups", "skill_group")):
        cur.execute(f"SELECT id, name_en FROM {name}")
        before = dict(cur.fetchall())
        after = {row[0]: row[1] for row in tables[table]}
        added, removed = sorted(set(after) - set(before)), sorted(set(before) - set(after))
        changes[table] = {
            "before": len(before),
            "after": len(after),
            "added": len(added),
            "removed": len(removed),
            "added_examples": [after[i] for i in added[:20]],
            "removed_examples": [before[i] for i in removed[:20]],
        }
    for table, name in (("aliases", "alias"), ("occupation_skills", "occupation_skill"), ("edges", "map_edge")):
        cur.execute(f"SELECT count(*) FROM {name}")
        changes[table] = {"before": cur.fetchone()[0], "after": len(tables[table])}
    return changes


def publish(args: argparse.Namespace) -> None:
    import psycopg
    from psycopg.types.json import Jsonb

    snap = snapshot.read(args.dir)
    tables, manifest = snap.tables, snap.manifest
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        current = _current(cur)
        if current and current[1] == manifest["content_hash"]:
            print(f"unchanged: the snapshot is the same as the current version {current[0]}")
            _output(version=current[0], changed="false")
            return
        if current and not args.force:
            for table in GUARDED_TABLES:
                before, after = current[2].get(table, 0), len(tables[table])
                if before and after < before * (1 - MAX_SHRINK):
                    sys.exit(
                        f"refused: {table} would shrink from {before} to {after} rows "
                        f"(more than {MAX_SHRINK:.0%}). Check the sources, or publish with --force."
                    )
        changes = _changes(cur, tables)

        cur.executemany(unify._SQL["occupations"], tables["occupations"])
        cur.executemany(
            """INSERT INTO skill (id, name_en, description, kind, group_id) VALUES (%s, %s, %s, %s, %s)
               ON CONFLICT (id) DO UPDATE SET name_en = EXCLUDED.name_en, description = EXCLUDED.description,
                   kind = EXCLUDED.kind, group_id = EXCLUDED.group_id""",
            tables["skills"],
        )
        for name in ("occupation_skill", "alias", "skill_group", "skill_merge", "map_edge"):
            cur.execute(f"DELETE FROM {name}")
        cur.execute("DELETE FROM skill WHERE id <> ALL(%s)", ([row[0] for row in tables["skills"]],))
        cur.execute("DELETE FROM occupation WHERE id <> ALL(%s)", ([row[0] for row in tables["occupations"]],))
        for table, target in _COPY.items():
            with cur.copy(f"COPY {target} FROM STDIN") as copy:
                for row in tables[table]:
                    copy.write_row(row)

        # A snapshot from before the map had coordinates leaves the current ones alone.
        if tables["positions"]:
            cur.execute("CREATE TEMP TABLE new_position (id TEXT PRIMARY KEY, x DOUBLE PRECISION, y DOUBLE PRECISION) ON COMMIT DROP")
            with cur.copy("COPY new_position (id, x, y) FROM STDIN") as copy:
                for row in tables["positions"]:
                    copy.write_row(row)
            for name in ("occupation", "skill"):
                cur.execute(
                    f"""UPDATE {name} t SET map_x = p.x, map_y = p.y FROM {name} o
                        LEFT JOIN new_position p ON p.id = o.id
                        WHERE t.id = o.id AND (t.map_x, t.map_y) IS DISTINCT FROM (p.x, p.y)"""
                )

        cur.execute("UPDATE map_version SET is_current = false WHERE is_current")
        cur.execute(
            """INSERT INTO map_version (version, built_at, content_hash, git_sha, sources, params, counts, changes, note, is_current)
               SELECT coalesce(max(version), 0) + 1, %s, %s, %s, %s, %s, %s, %s, %s, true FROM map_version
               RETURNING version""",
            (
                manifest.get("built_at"),
                manifest["content_hash"],
                manifest.get("git_sha") or None,
                Jsonb(manifest.get("sources", {})),
                Jsonb(manifest.get("params", {})),
                Jsonb(manifest["counts"]),
                Jsonb(changes),
                args.note or None,
            ),
        )
        version = cur.fetchone()[0]
        conn.commit()
    print(f"published version {version} ({manifest['content_hash'][:12]})")
    print(json.dumps(changes, indent=2, ensure_ascii=False))
    _output(version=version, changed="true")


def versions(args: argparse.Namespace) -> None:
    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT version, published_at, is_current, content_hash, sources, counts, note FROM map_version ORDER BY version"
        )
        for version, published_at, is_current, digest, sources, counts, note in cur.fetchall():
            mark = "*" if is_current else " "
            print(f"{mark} v{version} {published_at:%Y-%m-%d %H:%M} {digest[:12]} {sources} {counts} {note or ''}")


def notes(args: argparse.Namespace) -> None:
    """Prints a version's release notes (Markdown)."""
    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT published_at, content_hash, sources, params, counts, changes, note FROM map_version WHERE version = %s",
            (args.version,),
        )
        row = cur.fetchone()
    if not row:
        sys.exit(f"there is no version {args.version}")
    published_at, digest, sources, params, counts, changes, note = row
    lines = [
        f"Published {published_at:%Y-%m-%d %H:%M} UTC. Content hash `{digest}`.",
        *([f"Note: {note}."] if note else []),
        "",
        "Sources: " + ", ".join(f"{name} {version}" for name, version in sorted(sources.items())),
        "",
        "| Table | Rows | Before | Added | Removed |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for table, count in counts.items():
        change = changes.get(table, {})
        lines.append(
            f"| {table} | {count} | {change.get('before', '')} | {change.get('added', '')} | {change.get('removed', '')} |"
        )
    for table, change in changes.items():
        for key in ("added_examples", "removed_examples"):
            if change.get(key):
                lines += ["", f"{table}, {key.replace('_', ' ')}: " + "; ".join(change[key])]
    lines += ["", "Settings:", "```json", json.dumps(params, indent=2, sort_keys=True), "```"]
    print("\n".join(lines))


def _output(**values) -> None:
    """Hands values to the next steps of a GitHub Actions job."""
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            for key, value in values.items():
                f.write(f"{key}={value}\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)

    b = commands.add_parser("build", help="read the sources and write a snapshot folder")
    b.add_argument("--esco-dir", type=Path, required=True)
    b.add_argument("--esco-version", default="1.2.1")
    b.add_argument("--lang", default="en")
    b.add_argument("--onet-dir", type=Path)
    b.add_argument("--onet-version", default="")
    b.add_argument("--crosswalk", type=Path, help="ESCO-O*NET crosswalk CSV; needed with --onet-dir")
    b.add_argument("--out", type=Path, required=True)
    b.add_argument("--vectors", choices=["model", "hash"], default="model")
    b.add_argument("--relayout", action="store_true", help="lay out the whole map again; pins saved before keep their old places")
    b.set_defaults(run=build)

    p = commands.add_parser("publish", help="load a snapshot into the database as the next version")
    p.add_argument("--dir", type=Path, required=True)
    p.add_argument("--note", default="")
    p.add_argument("--force", action="store_true", help="publish even if the map shrinks a lot")
    p.set_defaults(run=publish)

    v = commands.add_parser("versions", help="list the published versions")
    v.set_defaults(run=versions)

    n = commands.add_parser("notes", help="print the release notes of a version")
    n.add_argument("--version", type=int, required=True)
    n.set_defaults(run=notes)

    args = parser.parse_args()
    if args.command == "build" and args.onet_dir and not args.crosswalk:
        parser.error("--onet-dir needs --crosswalk")
    args.run(args)


if __name__ == "__main__":
    main()
