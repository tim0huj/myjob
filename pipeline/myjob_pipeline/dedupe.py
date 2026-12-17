"""Finds the O*NET skills, knowledge areas and tools that ESCO already has.

ESCO is the base, so each O*NET item is compared with the ESCO skills and ends up as
one of three things:

- a duplicate, which is merged into the ESCO skill (its name becomes one more label);
- an example of a broader ESCO skill ("Google Sheets" is listed by ESCO under
  "use spreadsheets software"): it stays a skill of its own, with that ESCO skill as
  a parent in the mind map;
- neither: it stays a skill of its own.

How a duplicate is recognised, in order:

1. name: the same name as an ESCO skill, ignoring case, punctuation and a trailing
   "(...)" qualifier.
2. label: the name is one of the other labels ESCO lists for a skill, and the two
   names say the same thing (one contains the other, or their vectors are close).
   A label match that fails this test is an example, not a duplicate.
3. meaning: no label matches, but the vectors of the two names are very close and
   each is the other's nearest name.
"""

from collections.abc import Sequence
from dataclasses import dataclass

from .models import SkillRecord
from .unify import normalise_label
from .vectors import Vectors, top_k

# Cosine between the name vectors, for the sentence-embedding model. Chosen by
# reading the pairs around each value on the real data (see the build log).
SAME_AS_LABEL = 0.75  # a label match counts as the same skill from here
SAME_BY_MEANING = {"tool": 0.93, "skill": 0.88, "knowledge": 0.88, "attitude": 0.88}


@dataclass(frozen=True)
class Match:
    onet_code: str
    esco_code: str
    method: str  # 'name' | 'label' | 'meaning'
    score: float  # cosine of the two names, 1.0 for 'name'


@dataclass
class Deduped:
    merges: dict[str, Match]  # O*NET code -> the ESCO skill it duplicates
    parents: dict[str, str]  # O*NET code -> the broader ESCO skill it is an example of
    near_misses: list[tuple[float, str, str]]  # (score, O*NET name, ESCO name) just under the bar


def _tokens(text: str) -> frozenset[str]:
    return frozenset(normalise_label(text).split())


def _contains(a: str, b: str) -> bool:
    ta, tb = _tokens(a), _tokens(b)
    return bool(ta and tb) and (ta <= tb or tb <= ta)


def find_duplicates(
    esco_skills: Sequence[SkillRecord], onet_skills: Sequence[SkillRecord], vectors: Vectors
) -> Deduped:
    esco_skills = sorted(esco_skills, key=lambda s: s.code)
    onet_skills = sorted(onet_skills, key=lambda s: s.code)
    by_name: dict[str, list[int]] = {}
    by_label: dict[str, list[int]] = {}
    for i, skill in enumerate(esco_skills):
        by_name.setdefault(normalise_label(skill.name), []).append(i)
        for label in skill.labels:
            owners = by_label.setdefault(normalise_label(label.text), [])
            if i not in owners:
                owners.append(i)

    esco_vectors = vectors([s.name for s in esco_skills])
    onet_vectors = vectors([s.name for s in onet_skills])
    nearest_esco, nearest_esco_score = top_k(onet_vectors, esco_vectors, 1)
    nearest_onet, _ = top_k(esco_vectors, onet_vectors, 1)

    out = Deduped({}, {}, [])
    for i, skill in enumerate(onet_skills):
        key = normalise_label(skill.name)
        same_name = by_name.get(key, [])
        if len(same_name) == 1:
            out.merges[skill.code] = Match(skill.code, esco_skills[same_name[0]].code, "name", 1.0)
            continue
        if same_name:  # two ESCO skills share this name: cannot tell which one is meant
            continue

        candidates = by_label.get(key, [])
        if candidates:
            scores = esco_vectors[candidates] @ onet_vectors[i]
            best = max(range(len(candidates)), key=lambda c: (round(float(scores[c]), 4), -candidates[c]))
            target, score = esco_skills[candidates[best]], round(float(scores[best]), 4)
            if _contains(skill.name, target.name) or score >= SAME_AS_LABEL:
                out.merges[skill.code] = Match(skill.code, target.code, "label", score)
            elif skill.kind == "tool":
                out.parents[skill.code] = target.code
            continue

        if nearest_esco.shape[1] == 0:
            continue
        j, score = int(nearest_esco[i, 0]), float(nearest_esco_score[i, 0])
        if int(nearest_onet[j, 0]) != i:
            continue
        if score >= SAME_BY_MEANING[skill.kind]:
            out.merges[skill.code] = Match(skill.code, esco_skills[j].code, "meaning", round(score, 4))
        elif score >= SAME_BY_MEANING[skill.kind] - 0.08:
            out.near_misses.append((round(score, 4), skill.name, esco_skills[j].name))
    out.near_misses.sort(reverse=True)
    return out
