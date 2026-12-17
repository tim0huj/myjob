"""Analyses a person's documents into a mix of skills and occupations.

Steps (plan: "분석 파이프라인 상세"):
  1. Claude splits the documents into work statements.
  2. Each statement is searched against the skill map (db/search.sql).
  3. Claude decides which of the found skills each statement really shows.
  4. scoring.py turns that evidence into skill shares.
  5. Occupations linked to those skills are ranked, Claude drops the ones that
     do not fit, and scoring.py turns the rest into occupation shares.

Claude only ever chooses among ids that came from the database, so the result
cannot contain a skill or occupation that is not on the map.

Usage:
  python -m myjob_pipeline.analyze --doc resume=cv.txt --doc job_description=jd.txt
"""

import argparse
import datetime
import json
import os
import sys
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from typing import Protocol, TypeVar

from pydantic import BaseModel

from . import scoring

MODEL = "claude-opus-5-5"
EFFORT = "medium"
MAX_TOKENS = 16000
SKILL_CANDIDATES = 25
OCCUPATION_CANDIDATES = 15
MAX_SKILLS_PER_STATEMENT = 5
MAX_OCCUPATIONS = 5
TOP_OCCUPATIONS = 3
TOP_SKILLS = 7

T = TypeVar("T", bound=BaseModel)


# ---- what Claude returns -------------------------------------------------


class Statement(BaseModel):
    document: int  # number of the document it came from
    text: str  # one thing the person did, in English
    search_terms: list[str]  # short skill, tool or knowledge names for the search
    end_year: int | None  # year the work ended; null if current or unknown


class Extraction(BaseModel):
    job_titles: list[str]
    statements: list[Statement]


class SkillPick(BaseModel):
    skill_id: str
    confidence: float  # 0..1


class StatementSkills(BaseModel):
    statement: int
    skills: list[SkillPick]


class SkillJudgement(BaseModel):
    results: list[StatementSkills]


class OccupationPick(BaseModel):
    occupation_id: str
    reason: str


class OccupationJudgement(BaseModel):
    occupations: list[OccupationPick]


# ---- what the analysis needs from outside ----------------------------------


@dataclass(frozen=True)
class Document:
    kind: str  # a key of scoring.DOCUMENT_WEIGHT
    text: str


@dataclass(frozen=True)
class SkillCandidate:
    skill_id: str
    name: str
    kind: str
    matched_label: str


class Llm(Protocol):
    def ask(self, system: str, user: str, answer: type[T]) -> T: ...


class Store(Protocol):
    def search_skills(self, text: str, n: int) -> list[SkillCandidate]: ...

    def search_occupations(self, text: str, n: int) -> list[str]: ...

    def occupations_for_skills(self, skill_ids: list[str]) -> dict[str, dict[str, float]]: ...

    def occupation_names(self, occupation_ids: list[str]) -> dict[str, str]: ...


class Refused(RuntimeError):
    """Claude declined the request."""


class ClaudeLlm:
    """Calls the Claude API. Reads the key from ANTHROPIC_API_KEY."""

    def __init__(self, model: str = MODEL, effort: str = EFFORT):
        import anthropic

        self.client = anthropic.Anthropic()
        self.model = model
        self.effort = effort
        self.input_tokens = 0
        self.output_tokens = 0
        self.calls = 0

    def ask(self, system: str, user: str, answer: type[T]) -> T:
        response = self.client.beta.messages.parse(
            model=self.model,
            max_tokens=MAX_TOKENS,
            thinking={"type": "adaptive"},
            output_config={"effort": self.effort},
            # If the model declines for policy reasons, the API retries once on
            # its default substitute model inside the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=system,
            messages=[{"role": "user", "content": user}],
            output_format=answer,
        )
        self.calls += 1
        self.input_tokens += response.usage.input_tokens
        self.output_tokens += response.usage.output_tokens
        if response.stop_reason == "refusal":
            raise Refused("Claude declined to analyse these documents.")
        if response.stop_reason == "max_tokens":
            raise RuntimeError("The answer was cut off; the documents are too long for one call.")
        if response.parsed_output is None:
            raise RuntimeError(f"No usable answer (stop_reason={response.stop_reason}).")
        return response.parsed_output


class PostgresStore:
    def __init__(self, connection):
        self.connection = connection

    def search_skills(self, text: str, n: int) -> list[SkillCandidate]:
        rows = self.connection.execute(
            "SELECT skill_id, name_en, kind, matched_label FROM search_skills(%s, %s)", (text, n)
        ).fetchall()
        return [SkillCandidate(*row) for row in rows]

    def search_occupations(self, text: str, n: int) -> list[str]:
        rows = self.connection.execute(
            "SELECT occupation_id FROM search_occupations(%s, %s)", (text, n)
        ).fetchall()
        return [row[0] for row in rows]

    def occupations_for_skills(self, skill_ids: list[str]) -> dict[str, dict[str, float]]:
        rows = self.connection.execute(
            "SELECT occupation_id, skill_id, max(weight) FROM occupation_skill"
            " WHERE skill_id = ANY(%s) GROUP BY 1, 2",
            (skill_ids,),
        ).fetchall()
        result: dict[str, dict[str, float]] = defaultdict(dict)
        for occupation_id, skill_id, weight in rows:
            result[occupation_id][skill_id] = float(weight)
        return dict(result)

    def occupation_names(self, occupation_ids: list[str]) -> dict[str, str]:
        rows = self.connection.execute(
            "SELECT id, name_en FROM occupation WHERE id = ANY(%s)", (occupation_ids,)
        ).fetchall()
        return dict(rows)


# ---- prompts ---------------------------------------------------------------

EXTRACT_SYSTEM = """\
You prepare a person's career documents for a service that shows which mix of \
occupations and skills their work really is. The documents may be in any language.

Split them into work statements. A statement is one concrete thing the person did \
or is responsible for: an action, what it was applied to, and the tools or methods used. \
Write each statement in English, in one sentence, keeping tool and method names exactly. \
Split a line that covers several different activities; merge lines that repeat the same one. \
Leave out education, personal details, hobbies and claims with no activity behind them \
("team player"). For a job description, take the duties and requirements as statements.

For each statement also give:
- search_terms: 2 to 6 short names of the skills, tools or knowledge areas involved, as a \
skills catalogue would name them ("SQL", "data analysis", "negotiate supplier arrangements"). \
They are used to look the statement up in ESCO and O*NET.
- end_year: the year that work ended, or null if it is current or the document gives no date.
- document: the number of the document it came from.

job_titles: the person's job titles as written, most recent first, translated to English."""

JUDGE_SYSTEM = """\
You match work statements to a fixed skills catalogue (ESCO and O*NET). For every statement \
you get candidate skills found by a text search. The search is noisy: many candidates only \
share a word with the statement.

For each statement choose the candidates the statement is real evidence for, at most \
{max_skills}, and give each a confidence from 0 to 1:
- 0.9 and above: the statement names the skill or tool, or plainly describes doing it.
- around 0.6: doing this work clearly requires the skill, though it is not named.
- below 0.4: do not choose it.
Prefer the specific skill over a broad one when both fit. Use only skill_id values from the \
candidate list of that statement. A statement with no fitting candidate gets an empty list."""

OCCUPATION_SYSTEM = """\
You decide which occupations a person's work belongs to. You get their job titles, their \
work statements, and candidate occupations from ESCO and O*NET that share skills with them.

Choose the occupations that the statements show the person actually doing, at most \
{max_occupations}. A person can hold several at once (for example an analyst who also \
manages a team), but do not choose occupations that only share a general skill, or two \
candidates that are the same job under different names: keep the closer one. \
Use only occupation_id values from the candidate list. Give a one-sentence reason for each."""


# ---- the analysis ----------------------------------------------------------


@dataclass
class Share:
    id: str
    name: str
    share: float
    evidence: list[str] = field(default_factory=list)


@dataclass
class Report:
    job_titles: list[str]
    statements: int
    matched_statements: int
    occupations: list[Share]
    other_occupations: float
    skills: list[Share]


def _numbered_documents(documents: list[Document]) -> str:
    return "\n\n".join(
        f'<document number="{i}" kind="{doc.kind}">\n{doc.text.strip()}\n</document>'
        for i, doc in enumerate(documents, 1)
    )


def analyse(documents: list[Document], llm: Llm, store: Store, this_year: int | None = None) -> Report:
    for doc in documents:
        if doc.kind not in scoring.DOCUMENT_WEIGHT:
            raise ValueError(f"Unknown document kind: {doc.kind}")
    this_year = this_year or datetime.date.today().year

    extraction = llm.ask(EXTRACT_SYSTEM, _numbered_documents(documents), Extraction)
    statements = [s for s in extraction.statements if 1 <= s.document <= len(documents)]

    # Candidates: skills whose labels appear in the statement or its search terms.
    candidates: list[list[SkillCandidate]] = []
    for statement in statements:
        query = "; ".join([statement.text, *statement.search_terms])
        candidates.append(store.search_skills(query, SKILL_CANDIDATES))

    skill_names: dict[str, str] = {}
    blocks = []
    for number, (statement, found) in enumerate(zip(statements, candidates), 1):
        if not found:
            continue
        lines = [f"Statement {number}: {statement.text}"]
        for candidate in found:
            skill_names[candidate.skill_id] = candidate.name
            lines.append(f"  {candidate.skill_id} | {candidate.name} ({candidate.kind})")
        blocks.append("\n".join(lines))

    evidence: list[scoring.Evidence] = []
    skill_evidence: dict[str, list[str]] = defaultdict(list)
    matched: set[int] = set()
    if blocks:
        judgement = llm.ask(
            JUDGE_SYSTEM.format(max_skills=MAX_SKILLS_PER_STATEMENT),
            "\n\n".join(blocks),
            SkillJudgement,
        )
        for result in judgement.results:
            if not 1 <= result.statement <= len(statements):
                continue
            statement = statements[result.statement - 1]
            allowed = {c.skill_id for c in candidates[result.statement - 1]}
            picks = [p for p in result.skills if p.skill_id in allowed and p.confidence >= 0.4]
            for pick in picks[:MAX_SKILLS_PER_STATEMENT]:
                years_ago = max(0, this_year - statement.end_year) if statement.end_year else 0
                evidence.append(
                    scoring.Evidence(
                        skill_id=pick.skill_id,
                        document_kind=documents[statement.document - 1].kind,
                        confidence=min(1.0, pick.confidence),
                        years_ago=years_ago,
                    )
                )
                if statement.text not in skill_evidence[pick.skill_id]:
                    skill_evidence[pick.skill_id].append(statement.text)
                matched.add(result.statement)

    skills = scoring.skill_shares(evidence)

    occupations: list[Share] = []
    other = 0.0
    if skills:
        linked = store.occupations_for_skills(list(skills))
        scores = {
            occupation_id: sum(skills[s] * weight for s, weight in weights.items())
            for occupation_id, weights in linked.items()
        }
        ranked = sorted(scores, key=lambda occupation_id: (-scores[occupation_id], occupation_id))
        candidate_ids = ranked[:OCCUPATION_CANDIDATES]
        for title in extraction.job_titles[:3]:
            for occupation_id in store.search_occupations(title, 3):
                if occupation_id not in candidate_ids:
                    candidate_ids.append(occupation_id)
        names = store.occupation_names(candidate_ids)
        candidate_ids = [i for i in candidate_ids if i in names]

        if candidate_ids:
            prompt = "\n".join(
                [
                    "Job titles: " + ("; ".join(extraction.job_titles) or "(none given)"),
                    "",
                    "Work statements:",
                    *[f"- {s.text}" for s in statements],
                    "",
                    "Candidate occupations:",
                    *[f"  {i} | {names[i]}" for i in candidate_ids],
                ]
            )
            choice = llm.ask(
                OCCUPATION_SYSTEM.format(max_occupations=MAX_OCCUPATIONS), prompt, OccupationJudgement
            )
            reasons = {
                p.occupation_id: p.reason for p in choice.occupations if p.occupation_id in names
            }
            chosen = list(reasons)[:MAX_OCCUPATIONS]
            shares = scoring.occupation_shares(skills, {i: linked.get(i, {}) for i in chosen})
            other = shares.get(scoring.OTHER, 0.0)
            occupations = [
                Share(i, names[i], share, [reasons[i]])
                for i, share in scoring.top(shares, TOP_OCCUPATIONS)
            ]

    return Report(
        job_titles=extraction.job_titles,
        statements=len(statements),
        matched_statements=len(matched),
        occupations=occupations,
        other_occupations=other,
        skills=[
            Share(i, skill_names[i], share, skill_evidence[i][:3])
            for i, share in scoring.top(skills, TOP_SKILLS)
        ],
    )


def render(report: Report) -> str:
    lines = [
        "Job titles: " + ("; ".join(report.job_titles) or "-"),
        f"Work statements: {report.statements} ({report.matched_statements} matched to skills)",
        "",
        f"Top {TOP_OCCUPATIONS} occupations",
    ]
    for item in report.occupations:
        lines.append(f"  {item.share:6.1%}  {item.name}  [{item.id}]")
        lines += [f"           {reason}" for reason in item.evidence]
    if not report.occupations:
        lines.append("  (none found)")
    lines += ["", f"Top {TOP_SKILLS} skills (share of all skill evidence)"]
    for item in report.skills:
        lines.append(f"  {item.share:6.1%}  {item.name}  [{item.id}]")
        lines += [f"           - {text}" for text in item.evidence]
    if not report.skills:
        lines.append("  (none found)")
    return "\n".join(lines)


def _parse_doc(value: str) -> Document:
    kind, _, path = value.partition("=")
    if not path or kind not in scoring.DOCUMENT_WEIGHT:
        kinds = ", ".join(scoring.DOCUMENT_WEIGHT)
        raise argparse.ArgumentTypeError(f"use KIND=PATH, where KIND is one of: {kinds}")
    with open(path, encoding="utf-8") as handle:
        return Document(kind, handle.read())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--doc", action="append", required=True, type=_parse_doc, metavar="KIND=PATH")
    parser.add_argument("--json", help="also write the report to this file as JSON")
    parser.add_argument("--database-url", default=os.environ.get("DATABASE_URL"))
    args = parser.parse_args(argv)
    if not args.database_url:
        parser.error("set DATABASE_URL or pass --database-url")

    import psycopg

    llm = ClaudeLlm()
    try:
        with psycopg.connect(args.database_url) as connection:
            report = analyse(args.doc, llm, PostgresStore(connection))
    except Refused as error:
        print(error, file=sys.stderr)
        return 2
    print(render(report))
    print(
        f"\nClaude API: {llm.calls} calls, {llm.input_tokens} input tokens,"
        f" {llm.output_tokens} output tokens ({llm.model})"
    )
    if args.json:
        with open(args.json, "w", encoding="utf-8") as handle:
            json.dump(asdict(report), handle, ensure_ascii=False, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
