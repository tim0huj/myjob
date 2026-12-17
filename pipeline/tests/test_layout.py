import math
from pathlib import Path

from myjob_pipeline import layout, snapshot

GROUPS = [("isco_2", "Professionals", "", "2", None), ("isco_7", "Craft workers", "", "7", None)]


def occupations(count=120):
    rows = list(GROUPS)
    for n in range(count):
        code = "2511" if n % 2 == 0 else "7212"
        rows.append((f"occ_{n:06d}", f"job {n}", "", code, f"isco_{code[0]}"))
    return rows


def links(rows):
    # Even occupations share one skill, odd ones another.
    return [(row[0], "skl_a" if row[3] == "2511" else "skl_b", 1.0, "essential", "esco") for row in rows if row[0].startswith("occ_")]


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def test_alike_occupations_end_up_together_and_nothing_overlaps():
    rows = occupations()
    edges = [("occupation_related", "occ_000000", "occ_000002", 0.8, "onet"), ("broader", "skl_a", "sgrp_x", 1.0, "esco")]
    place = {i: (x, y) for i, x, y in layout.layout(rows, edges, links(rows))}

    assert all(0 <= x <= layout.SIZE and 0 <= y <= layout.SIZE for x, y in place.values())
    even = [place[r[0]] for r in rows if r[3] == "2511" and r[0].startswith("occ_")]
    odd = [place[r[0]] for r in rows if r[3] == "7212"]
    within = sum(distance(a, b) for a in even for b in even) / len(even) ** 2
    between = sum(distance(a, b) for a in even for b in odd) / (len(even) * len(odd))
    assert within < between / 2
    leaves = even + odd
    assert min(distance(a, b) for i, a in enumerate(leaves) for b in leaves[i + 1 :]) > layout.MIN_GAP * 0.8
    # A group sits in the middle of its occupations, a skill in the middle of those that need it.
    middle = (sum(p[0] for p in even) / len(even), sum(p[1] for p in even) / len(even))
    assert distance(place["isco_2"], middle) < 0.2 and distance(place["skl_a"], middle) < 0.2


def test_the_same_input_gives_the_same_map():
    rows = occupations()
    assert layout.layout(rows, [], links(rows)) == layout.layout(list(reversed(rows)), [], links(rows))


def test_a_rebuild_keeps_places_and_puts_a_new_occupation_by_its_neighbours():
    rows = occupations()
    first = layout.layout(rows, [], links(rows))
    existing = {i: (x, y) for i, x, y in first if i.startswith("occ_")}

    rows.append(("occ_000999", "new job", "", "7212", "isco_7"))
    edges = [("occupation_related", "occ_000001", "occ_000999", 0.9, "skills")]
    second = {i: (x, y) for i, x, y in layout.layout(rows, edges, links(rows), existing)}

    assert all(second[i] == place for i, place in existing.items())
    assert distance(second["occ_000999"], existing["occ_000001"]) < 10


def test_a_snapshot_made_before_positions_existed_still_reads(tmp_path: Path):
    tables = {table: [] for table in snapshot.TABLES if table not in snapshot.OPTIONAL}
    tables["occupations"] = [("occ_000001", "job", "", "2511", None)]
    old_hash = snapshot.content_hash(tables)
    manifest = snapshot.write(snapshot.Snapshot(dict(tables)), tmp_path)
    assert manifest["content_hash"] == old_hash
    (tmp_path / "positions.csv.gz").unlink()
    assert snapshot.read(tmp_path).tables["positions"] == []

    with_places = {**tables, "positions": [("occ_000001", 10.5, 20.0)]}
    assert snapshot.content_hash(with_places) != old_hash
    snapshot.write(snapshot.Snapshot(with_places), tmp_path)
    assert snapshot.read(tmp_path).tables["positions"] == [("occ_000001", 10.5, 20.0)]
