"""Gives every occupation and skill a place on the full map (x and y from 0 to 1000).

Occupations are laid out so that related ones end up near each other: the
"occupation_related" edges pull connected occupations together, the ISCO-08 tree
keeps each occupational group in one region, and everything pushes everything
else away a little so the map does not collapse. An ISCO group sits in the middle
of its occupations. A skill sits in the weighted middle of the occupations that
need it.

Pins are placed with these coordinates, so they must not move from one build to
the next. A build therefore keeps the places it is given (`existing`) and only
finds places for what is new, next to its neighbours. Without any existing places
the whole layout is computed; it uses no random numbers.
"""

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence

import numpy as np
from scipy import sparse

SIZE = 1000.0
MARGIN = 30.0
# What makes two occupations alike, and how much each part counts: skill profiles
# that overlap, each further digit of the ISCO-08 code they share (major group,
# sub-major, minor, unit group), and an "occupation_related" edge between them.
LIKE_SKILLS = 0.6
LIKE_TREE = (0.12, 0.08, 0.06, 0.06)
LIKE_EDGE = 0.4
LIKE_UNCODED = 0.5
PERPLEXITY = 30.0
# The least distance between two occupations on the finished map, in map units.
MIN_GAP = 5.0
SPREAD_STEPS = 60
_GOLDEN = math.pi * (3 - math.sqrt(5))

Place = tuple[float, float]


def is_group(occupation_id: str) -> bool:
    return occupation_id.startswith("isco_")


def _spiral(index: int, count: int, radius: float) -> Place:
    """Point `index` of `count` spread evenly over a disc."""
    r = radius * math.sqrt((index + 0.5) / max(count, 1))
    return r * math.cos(index * _GOLDEN), r * math.sin(index * _GOLDEN)


def _likeness(
    ids: Sequence[str],
    codes: Mapping[str, str],
    related: Sequence[tuple[int, int, float]],
    links: Mapping[tuple[str, str], float],
) -> np.ndarray:
    """How alike each pair of occupations is, from 0 to 1."""
    n = len(ids)
    index = {i: k for k, i in enumerate(ids)}
    # Skill profiles; a skill that few occupations need counts for more.
    skills = {s: k for k, s in enumerate(sorted({s for s, _ in links}))}
    keys = sorted(links)
    matrix = sparse.csr_matrix(
        (
            np.array([links[key] for key in keys], dtype=np.float64),
            ([index[o] for _, o in keys], [skills[s] for s, _ in keys]),
        ),
        shape=(n, max(len(skills), 1)),
    )
    counts = np.asarray((matrix > 0).sum(axis=0)).ravel()
    weighted = (matrix @ sparse.diags(np.log(n / np.maximum(counts, 1)))).tocsr()
    norms = np.sqrt(np.asarray(weighted.multiply(weighted).sum(axis=1)).ravel())
    profiles = (sparse.diags(1.0 / np.where(norms == 0, 1.0, norms)) @ weighted).tocsr()
    alike = LIKE_SKILLS * np.clip((profiles @ profiles.T).toarray(), 0.0, 1.0)
    # The ISCO tree: the more digits of the code two occupations share, the more alike.
    for digits, share in zip((1, 2, 3, 4), LIKE_TREE):
        _, member_of = np.unique([codes[i][:digits] for i in ids], return_inverse=True)
        alike += share * (member_of[:, None] == member_of[None, :])
    # Occupations without a code have only each other to go by: keep them in one place.
    uncoded = np.array([codes[i].startswith("-") for i in ids])
    alike[np.ix_(uncoded, uncoded)] += LIKE_UNCODED
    for a, b, weight in related:
        alike[a, b] += LIKE_EDGE * weight
        alike[b, a] += LIKE_EDGE * weight
    return np.clip(alike, 0.0, 1.0)


def _full_layout(
    ids: Sequence[str],
    codes: Mapping[str, str],
    related: Sequence[tuple[int, int, float]],
    links: Mapping[tuple[str, str], float],
) -> np.ndarray:
    """Places every occupation at once (t-SNE over how alike the occupations are)."""
    n = len(ids)
    if n < 5:
        return np.array([_spiral(k, n, 1.0) for k in range(n)], dtype=np.float64).reshape(n, 2)
    from sklearn.manifold import TSNE

    distance = np.round(1.0 - _likeness(ids, codes, related, links), 4)
    np.fill_diagonal(distance, 0.0)
    model = TSNE(
        n_components=2, metric="precomputed", init="random", random_state=0,
        perplexity=min(PERPLEXITY, (n - 1) / 3), method="barnes_hut" if n > 500 else "exact",
    )
    return model.fit_transform(distance).astype(np.float64)


def _fit(places: np.ndarray) -> np.ndarray:
    """Scales the layout into the map square, keeping its proportions."""
    low, high = places.min(axis=0), places.max(axis=0)
    span = max(float((high - low).max()), 1e-9)
    return MARGIN + (places - (low + high) / 2 + span / 2) / span * (SIZE - 2 * MARGIN)


def _spread(places: np.ndarray) -> np.ndarray:
    """Pushes apart occupations that sit closer than MIN_GAP, so each dot can be seen and pointed at."""
    places = places.copy()
    n = len(places)
    for _ in range(SPREAD_STEPS):
        move = np.zeros_like(places)
        for start in range(0, n, 512):
            delta = places[start : start + 512, None, :] - places[None, :, :]
            distance = np.sqrt((delta**2).sum(axis=2))
            rows = np.arange(delta.shape[0])
            distance[rows, rows + start] = np.inf
            # Two dots on the very same spot are pushed apart along a direction set by their order.
            same = distance < 1e-6
            if same.any():
                r, c = np.nonzero(same)
                angle = (r + start + c) * _GOLDEN
                sign = np.where(r + start < c, 1.0, -1.0)
                delta[r, c] = np.stack([np.cos(angle) * sign, np.sin(angle) * sign], axis=1) * 1e-3
                distance[r, c] = 1e-3
            push = np.clip((MIN_GAP - distance) / 2, 0.0, None) / distance
            move[start : start + 512] = (delta * push[:, :, None]).sum(axis=1)
        if not move.any():
            break
        places += move * 0.8
    return places


def _round(value: float) -> float:
    return round(float(value), 1)


def layout(
    occupations: Iterable[tuple],
    edges: Iterable[tuple],
    links: Iterable[tuple],
    existing: Mapping[str, Place] | None = None,
) -> list[tuple[str, float, float]]:
    """Rows (id, x, y) for occupations, ISCO groups and skills.

    occupations: (id, name_en, description, isco_code, parent_id); edges: the map's
    edges (kind, from_id, to_id, weight, sources); links: (occupation_id, skill_id,
    weight, relation, source). existing: places of occupations from the build before.
    """
    occupations = sorted(occupations, key=lambda row: row[0])
    leaves = [row[0] for row in occupations if not is_group(row[0])]
    # Occupations without an ISCO code count as one group of their own ("-").
    codes = {row[0]: (row[3] or "-").ljust(4, "-") for row in occupations if not is_group(row[0])}
    index = {i: n for n, i in enumerate(leaves)}
    related = [
        (index[a], index[b], float(weight))
        for kind, a, b, weight, _ in sorted(edges)
        if kind == "occupation_related" and a in index and b in index
    ]

    strongest: dict[tuple[str, str], float] = {}
    for occupation, skill, weight, *_ in links:
        if occupation in index:
            strongest[(skill, occupation)] = max(strongest.get((skill, occupation), 0.0), float(weight))

    kept = {i: existing[i] for i in leaves if existing and i in existing}
    place: dict[str, Place] = {}
    if leaves and len(kept) < len(leaves) / 2:
        # Nothing (or too little) to keep: lay out everything.
        fitted = _fit(_spread(_fit(_full_layout(leaves, codes, related, strongest))))
        place = {i: (_round(x), _round(y)) for i, (x, y) in zip(leaves, fitted)}
    else:
        place = dict(kept)
        neighbours: dict[int, list[tuple[int, float]]] = defaultdict(list)
        for a, b, weight in related:
            neighbours[a].append((b, weight))
            neighbours[b].append((a, weight))
        for i in leaves:  # in id order, so a new occupation can lean on one placed just before
            if i in place:
                continue
            near = [(place[leaves[j]], weight) for j, weight in neighbours[index[i]] if leaves[j] in place]
            for digits in (4, 2, 1):
                if near:
                    break
                near = [(place[j], 1.0) for j in leaves if j in place and codes[j][:digits] == codes[i][:digits]]
            if not near:
                near = [((SIZE / 2, SIZE / 2), 1.0)]
            total = sum(weight for _, weight in near)
            # A small step aside, different for each id, so it does not sit exactly on a neighbour.
            dx, dy = _spiral(index[i] % 97, 97, 4.0)
            x = sum(p[0] * weight for p, weight in near) / total + dx
            y = sum(p[1] * weight for p, weight in near) / total + dy
            place[i] = (_round(min(max(x, 0.0), SIZE)), _round(min(max(y, 0.0), SIZE)))

    rows = [(i, *place[i]) for i in leaves]

    # ISCO groups: the middle of the occupations whose code starts with the group's code.
    sums: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for i in leaves:
        code = codes[i]
        if code.startswith("-"):
            continue
        for digits in range(1, 5):
            entry = sums[code[:digits]]
            entry[0] += place[i][0]
            entry[1] += place[i][1]
            entry[2] += 1
    for row in occupations:
        if is_group(row[0]) and row[3] in sums:
            x, y, count = sums[row[3]]
            rows.append((row[0], _round(x / count), _round(y / count)))

    # Skills: the weighted middle of the occupations that need them.
    by_skill: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for (skill, occupation), weight in sorted(strongest.items()):
        entry = by_skill[skill]
        entry[0] += place[occupation][0] * weight
        entry[1] += place[occupation][1] * weight
        entry[2] += weight
    for skill, (x, y, total) in sorted(by_skill.items()):
        if total > 0:
            rows.append((skill, _round(x / total), _round(y / total)))
    return rows
