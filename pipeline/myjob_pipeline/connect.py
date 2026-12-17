"""Connects the unified skills and occupations into a mind map.

Occupations already form a tree (ISCO-08 groups). This module adds:

- skill groups: the ESCO skills hierarchy (skills, knowledge, transversal and language
  pillars) becomes the upper levels for skills, under ESCO's own group names. Software
  that only O*NET lists is grouped under O*NET's software categories, which hang under
  ESCO's "working with computers". Every skill gets one main group.
- "broader" edges: every parent ESCO publishes for a skill (a skill can have several),
  and the broader ESCO skill that lists an O*NET tool as an example.
- "skill_related" edges between skills: links ESCO publishes, skills that the same
  occupations need ("together"; not for skills nearly every occupation needs), and names that mean nearly the same ("meaning").
- "occupation_related" edges between occupations: O*NET's related occupations, and
  occupations whose skill profiles are alike ("skills").

Related edges have no direction and are stored once, with from_id < to_id.
"""

import math
import re
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field

import numpy as np
from scipy import sparse

from .esco import SkillGroup
from .models import SkillRecord
from .unify import Unified
from .vectors import Vectors, top_k

ESCO_RELATION_WEIGHT = {"essential": 1.0, "optional": 0.7}
# The ESCO group that O*NET's software categories are placed under.
SOFTWARE_PARENT_CODE = "S5"

TOGETHER_MIN, TOGETHER_SHARED_MIN, TOGETHER_PER_SKILL = 0.3, 2, 8
# A skill that more than this share of occupations need (reading, spreadsheets) goes
# together with nearly everything, so it gets no "together" edges.
TOGETHER_MAX_SHARE = 0.05
MEANING_MIN, MEANING_PER_SKILL = 0.8, 5
PROFILE_MIN, PROFILE_PER_OCCUPATION = 0.25, 8
GROUP_VOTERS = 5


@dataclass
class Connected:
    groups: list[tuple] = field(default_factory=list)  # id, name_en, description, code, parent_id, source
    skill_group: dict[str, str] = field(default_factory=dict)  # skill id -> main group id
    edges: list[tuple] = field(default_factory=list)  # kind, from_id, to_id, weight, sources


def group_id(code: str) -> str:
    return f"sgrp_{code}"


def category_id(name: str) -> str:
    return "sgrp_onet_" + re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


class _Edges:
    def __init__(self) -> None:
        self._edges: dict[tuple[str, str, str], tuple[float, set[str]]] = {}

    def add(self, kind: str, a: str, b: str, weight: float, source: str, directed: bool = False) -> None:
        if a == b:
            return
        if not directed and b < a:
            a, b = b, a
        old_weight, sources = self._edges.get((kind, a, b), (0.0, set()))
        self._edges[(kind, a, b)] = (max(old_weight, weight), sources | {source})

    def rows(self) -> list[tuple]:
        return [
            (kind, a, b, round(weight, 2), "+".join(sorted(sources)))
            for (kind, a, b), (weight, sources) in sorted(self._edges.items())
        ]


def _skill_tree(
    out: Connected,
    edges: _Edges,
    groups: Sequence[SkillGroup],
    broader: Iterable[tuple[str, str]],
    skill_ids: Mapping[str, str],
) -> None:
    """ESCO groups, each skill's main group, and a broader edge for every published parent."""
    group_by_uri = {g.code: g for g in groups}
    parents: dict[str, list[str]] = defaultdict(list)
    for narrower, wider in broader:
        if wider not in parents[narrower]:
            parents[narrower].append(wider)

    for group in sorted(groups, key=lambda g: (len(g.group_code), g.group_code)):
        wider = sorted(
            (group_by_uri[p].group_code for p in parents.get(group.code, []) if p in group_by_uri),
            key=lambda code: (-len(code), code),
        )
        parent = group_id(wider[0]) if wider else None
        out.groups.append((group_id(group.group_code), group.name, group.description, group.group_code, parent, "esco"))

    def groups_above(uri: str, seen: frozenset[str] = frozenset()) -> list[str]:
        """Codes of the nearest groups above a skill, looking through parent skills if it has no group."""
        direct = sorted(group_by_uri[p].group_code for p in parents.get(uri, []) if p in group_by_uri)
        if direct:
            return direct
        found: set[str] = set()
        for parent in parents.get(uri, []):
            if parent not in seen:
                found.update(groups_above(parent, seen | {uri}))
        return sorted(found)

    for uri, skill in sorted(skill_ids.items()):
        if uri not in parents:
            continue
        above = groups_above(uri)
        if above:
            out.skill_group[skill] = group_id(above[0])
        for parent in parents[uri]:
            if parent in group_by_uri:
                edges.add("broader", skill, group_id(group_by_uri[parent].group_code), 1.0, "esco", directed=True)
            elif parent in skill_ids:
                edges.add("broader", skill, skill_ids[parent], 1.0, "esco", directed=True)


def _onet_groups(
    out: Connected,
    edges: _Edges,
    unified: Unified,
    onet_skills: Sequence[SkillRecord],
    skill_ids: Mapping[str, str],
    example_of: Mapping[str, str],
    vectors: Vectors,
) -> None:
    """Main groups for the skills that came only from O*NET."""
    group_ids = {g[0] for g in out.groups}
    software_parent = group_id(SOFTWARE_PARENT_CODE) if group_id(SOFTWARE_PARENT_CODE) in group_ids else None
    merged = {row[1] for row in unified.merges}
    categories: set[str] = set()
    ungrouped: list[SkillRecord] = []
    for skill in sorted(onet_skills, key=lambda s: s.code):
        if skill.code in merged or skill.code not in skill_ids:
            continue
        own_id = skill_ids[skill.code]
        if skill.code in example_of and example_of[skill.code] in skill_ids:
            edges.add("broader", own_id, skill_ids[example_of[skill.code]], 1.0, "esco-label", directed=True)
        if skill.kind == "tool" and skill.description:
            categories.add(skill.description)
            out.skill_group[own_id] = category_id(skill.description)
            edges.add("broader", own_id, category_id(skill.description), 1.0, "onet", directed=True)
        else:
            ungrouped.append(skill)
    for name in sorted(categories):
        out.groups.append((category_id(name), name, "", "", software_parent, "onet"))

    # Anything else joins the group most of its nearest grouped ESCO skills are in.
    grouped = sorted((s for s in unified.skills if s[0] in out.skill_group and s[0] not in {
        skill_ids[o.code] for o in onet_skills if o.code in skill_ids and o.code not in merged
    }), key=lambda s: s[0])
    if not ungrouped or not grouped:
        return
    nearest, scores = top_k(vectors([s.name for s in ungrouped]), vectors([s[1] for s in grouped]), GROUP_VOTERS)
    for i, skill in enumerate(ungrouped):
        votes: dict[str, float] = defaultdict(float)
        for j, score in zip(nearest[i], scores[i]):
            votes[out.skill_group[grouped[int(j)][0]]] += max(float(score), 0.0)
        winner = min(votes, key=lambda g: (-round(votes[g], 4), g))
        out.skill_group[skill_ids[skill.code]] = winner
        edges.add("broader", skill_ids[skill.code], winner, 1.0, "meaning", directed=True)


def _related_skills(
    edges: _Edges,
    unified: Unified,
    esco_relations: Iterable[tuple[str, str, str]],
    skill_ids: Mapping[str, str],
    vectors: Vectors,
) -> None:
    for a, b, relation in esco_relations:
        if a in skill_ids and b in skill_ids and relation in ESCO_RELATION_WEIGHT:
            edges.add("skill_related", skill_ids[a], skill_ids[b], ESCO_RELATION_WEIGHT[relation], "esco")

    skills = sorted(unified.skills, key=lambda s: s[0])
    index = {s[0]: i for i, s in enumerate(skills)}

    # Skills that the same occupations need.
    matrix, _ = _occupation_skill_matrix(unified, index)
    if matrix.shape[0]:
        norms = np.sqrt(np.asarray(matrix.multiply(matrix).sum(axis=0)).ravel())
        columns = (matrix @ sparse.diags(np.where(norms == 0, 0.0, 1.0 / np.where(norms == 0, 1.0, norms)))).tocsc()
        present = (matrix > 0).astype(np.float32).tocsc()
        common = np.asarray(present.sum(axis=0)).ravel() > max(TOGETHER_MAX_SHARE * matrix.shape[0], TOGETHER_SHARED_MIN)
        for start in range(0, len(skills), 1024):
            block = np.round((columns[:, start : start + 1024].T @ columns).toarray(), 4)
            shared = (present[:, start : start + 1024].T @ present).toarray()
            block[shared < TOGETHER_SHARED_MIN] = 0.0
            block[:, common] = 0.0
            block[common[start : start + 1024]] = 0.0
            rows = np.arange(block.shape[0])
            block[rows, rows + start] = 0.0
            order = np.argsort(-block, axis=1, kind="stable")[:, :TOGETHER_PER_SKILL]
            for r in rows:
                for j in order[r]:
                    if block[r, j] >= TOGETHER_MIN:
                        edges.add("skill_related", skills[start + r][0], skills[int(j)][0], float(block[r, j]), "together")

    # Names that mean nearly the same.
    name_vectors = vectors([s[1] for s in skills])
    nearest, scores = top_k(name_vectors, name_vectors, MEANING_PER_SKILL, skip_same_index=True)
    for i in range(len(skills)):
        for j, score in zip(nearest[i], scores[i]):
            if score >= MEANING_MIN:
                edges.add("skill_related", skills[i][0], skills[int(j)][0], float(score), "meaning")


def _occupation_skill_matrix(unified: Unified, skill_index: Mapping[str, int]):
    """Occupations x skills, the strongest weight of each link. Also returns the occupation ids of the rows."""
    weights: dict[tuple[str, str], float] = {}
    for occupation, skill, weight, _, _ in unified.links:
        if skill in skill_index:
            weights[(occupation, skill)] = max(weights.get((occupation, skill), 0.0), weight)
    occupations = sorted({o for o, _ in weights})
    row = {o: i for i, o in enumerate(occupations)}
    keys = sorted(weights)
    matrix = sparse.csr_matrix(
        (
            np.array([weights[k] for k in keys], dtype=np.float32),
            ([row[o] for o, _ in keys], [skill_index[s] for _, s in keys]),
        ),
        shape=(len(occupations), len(skill_index)),
    )
    return matrix, occupations


def _related_occupations(
    edges: _Edges,
    unified: Unified,
    onet_related: Iterable[tuple[str, str, float]],
    onet_occupation_ids: Mapping[str, Sequence[str]],
) -> None:
    for a, b, weight in onet_related:
        for left in onet_occupation_ids.get(a, []):
            for right in onet_occupation_ids.get(b, []):
                edges.add("occupation_related", left, right, weight, "onet")

    # Occupations with alike skill profiles; a skill that few occupations need counts for more.
    index = {s[0]: i for i, s in enumerate(sorted(unified.skills, key=lambda s: s[0]))}
    matrix, occupations = _occupation_skill_matrix(unified, index)
    if len(occupations) < 2:
        return
    counts = np.asarray((matrix > 0).sum(axis=0)).ravel()
    idf = np.array([math.log(len(occupations) / c) if c else 0.0 for c in counts], dtype=np.float32)
    weighted = (matrix @ sparse.diags(idf)).tocsr()
    norms = np.sqrt(np.asarray(weighted.multiply(weighted).sum(axis=1)).ravel())
    profiles = (sparse.diags(np.where(norms == 0, 0.0, 1.0 / np.where(norms == 0, 1.0, norms))) @ weighted).tocsr()
    for start in range(0, len(occupations), 1024):
        block = np.round((profiles[start : start + 1024] @ profiles.T).toarray(), 4)
        rows = np.arange(block.shape[0])
        block[rows, rows + start] = 0.0
        order = np.argsort(-block, axis=1, kind="stable")[:, :PROFILE_PER_OCCUPATION]
        for r in rows:
            for j in order[r]:
                if block[r, j] >= PROFILE_MIN:
                    edges.add("occupation_related", occupations[start + r], occupations[int(j)], float(block[r, j]), "skills")


def connect(
    unified: Unified,
    skill_ids: Mapping[str, str],
    vectors: Vectors,
    groups: Sequence[SkillGroup] = (),
    broader: Iterable[tuple[str, str]] = (),
    esco_relations: Iterable[tuple[str, str, str]] = (),
    onet_skills: Sequence[SkillRecord] = (),
    example_of: Mapping[str, str] | None = None,
    onet_related: Iterable[tuple[str, str, float]] = (),
    onet_occupation_ids: Mapping[str, Sequence[str]] | None = None,
) -> Connected:
    out, edges = Connected(), _Edges()
    _skill_tree(out, edges, groups, broader, skill_ids)
    _onet_groups(out, edges, unified, onet_skills, skill_ids, example_of or {}, vectors)
    _related_skills(edges, unified, esco_relations, skill_ids, vectors)
    _related_occupations(edges, unified, onet_related, onet_occupation_ids or {})
    out.edges = edges.rows()
    return out
