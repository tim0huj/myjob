"""Source-neutral records that every taxonomy parser produces."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Label:
    lang: str
    text: str
    preferred: bool = False


@dataclass(frozen=True)
class OccupationRecord:
    source: str
    code: str  # the source's own id (ESCO URI, O*NET-SOC code)
    name: str
    description: str = ""
    isco_code: str | None = None
    labels: tuple[Label, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class SkillRecord:
    source: str
    code: str
    name: str
    kind: str  # 'knowledge' | 'skill' | 'tool' | 'attitude'
    description: str = ""
    labels: tuple[Label, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class RelationRecord:
    source: str
    occupation_code: str
    skill_code: str
    relation: str  # 'essential' | 'optional'
    weight: float  # 0..1
