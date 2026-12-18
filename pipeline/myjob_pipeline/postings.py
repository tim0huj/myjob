"""Collects job postings and counts which occupations and skills they ask for.

    python -m myjob_pipeline.postings collect --source usajobs --from 2026-11-01 --to 2026-11-30 --out data/postings
    python -m myjob_pipeline.postings extract --dir data/postings
    python -m myjob_pipeline.postings report

collect writes one file per source and month (the postings that opened in that month).
extract reads those files, finds the occupation each title names and the skills each
text mentions, and stores the counts per month. Running either again for the same
month replaces that month, so a month can be collected as often as needed.

The database holds counts only. The postings themselves stay in the monthly files,
which the workflow keeps as release assets.
"""

import argparse
import datetime as dt
import gzip
import hashlib
import html
import json
import os
import re
from collections import Counter
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .unify import normalise_label
from .vectors import MODEL, Vectors, top_k

METHOD = "2026-12-18.3"

# A title with no label of its own takes the occupation whose name is closest in
# meaning, from this cosine up (sentence-embedding model). On November 2026 of
# USAJOBS, matches under 0.90 were often a different occupation that shares a word
# ("Program Analyst" -> "software analyst" at 0.89, "Training Instructor" ->
# "fitness instructor" at 0.83).
TITLE_BY_MEANING = 0.90
# An (occupation, skill) pair is stored from this many postings in a month.
MIN_PAIR_POSTINGS = 2
MAX_PHRASE_WORDS = 6


@dataclass(frozen=True)
class Posting:
    source: str
    source_id: str
    title: str
    opened: dt.date
    closed: dt.date | None = None
    employer: str = ""
    codes: tuple[str, ...] = ()  # the source's own occupation codes
    url: str = ""
    text: str = ""

    @property
    def month(self) -> str:
        return self.opened.strftime("%Y-%m")


# ---------------------------------------------------------------- text

_TAG = re.compile(r"<[^>]+>")
_BREAK = re.compile(r"<\s*(br|/p|/li|/div|/h[1-6]|/tr)\s*/?>", re.IGNORECASE)


def clean_text(text: str) -> str:
    """Plain text from the HTML that postings are written in, one line per paragraph or list item."""
    text = _BREAK.sub("\n", text)
    text = html.unescape(_TAG.sub(" ", text)).replace("\xa0", " ")
    lines = (re.sub(r"[ \t\r\f\v]+", " ", line).strip() for line in text.split("\n"))
    return "\n".join(line for line in lines if line)


# Grade, rank and employment words that say nothing about which occupation a title is.
_TITLE_NOISE = frozenset(
    "supervisory supervisor lead senior junior principal chief deputy assistant associate staff "
    "trainee student intern recent graduate temporary term seasonal intermittent part full time "
    "direct hire detail promotion opportunity".split()
)


def title_keys(title: str) -> list[str]:
    """The forms of a title to look up, most exact first: as written, then without rank words."""
    full = normalise_label(re.sub(r"[-–—/,:]+", " ", title))
    words = [w for w in full.split() if w not in _TITLE_NOISE and not re.fullmatch(r"[0-9.]+|gs|i{1,3}|iv|v", w)]
    short = " ".join(words)
    return [k for k in dict.fromkeys((full, short)) if k]


# ---------------------------------------------------------------- occupations


@dataclass(frozen=True)
class TitleMatch:
    occupation_id: str
    method: str  # 'label' | 'series' | 'meaning'
    score: float


class OccupationMatcher:
    """Finds the occupation a posting title names.

    labels: (occupation id, label, is the occupation's own name) for every English label.
    """

    def __init__(self, labels: Iterable[tuple[str, str, bool]], vectors: Vectors | None = None, bar: float = TITLE_BY_MEANING):
        self._by_label: dict[str, str] = {}
        names: dict[str, str] = {}
        ambiguous: set[str] = set()
        for occupation_id, label, is_name in sorted(labels, key=lambda row: (not row[2], row[0], row[1])):
            key = normalise_label(label)
            if not key:
                continue
            if is_name:
                names.setdefault(occupation_id, label)
            known = self._by_label.setdefault(key, occupation_id)
            # A label that two occupations share only counts when it is the name of one of them.
            if known != occupation_id and not is_name and normalise_label(names.get(known, "")) != key:
                ambiguous.add(key)
        for key in ambiguous:
            del self._by_label[key]
        self._vectors = vectors
        self._bar = bar
        self._ids = sorted(names)
        self._name_matrix = vectors([names[i] for i in self._ids]) if vectors and names else None

    def match(self, titles: Sequence[str]) -> dict[str, TitleMatch]:
        """The match for each title that has one."""
        found: dict[str, TitleMatch] = {}
        open_titles: list[str] = []
        for title in dict.fromkeys(titles):
            for key in title_keys(title):
                if key in self._by_label:
                    found[title] = TitleMatch(self._by_label[key], "label", 1.0)
                    break
            else:
                open_titles.append(title)
        if self._name_matrix is not None and open_titles:
            queries = self._vectors([(title_keys(t) or [t])[-1] for t in open_titles])
            indexes, scores = top_k(queries, self._name_matrix, 1)
            for title, index, score in zip(open_titles, indexes[:, 0], scores[:, 0]):
                if score >= self._bar:
                    found[title] = TitleMatch(self._ids[int(index)], "meaning", round(float(score), 4))
        return found


class SeriesMatcher:
    """Finds the occupation of a United States federal occupational series ("0343").

    The official table (sources/opm-series-soc-2022.csv) gives each series a SOC code.
    O*NET occupations carry SOC codes, and the map knows which of its occupations each
    O*NET occupation is.

    Only a series with one exact SOC code is used ("13-1111"). About a third of the
    series point at a group of codes instead ("33-3010", "19-30XX"); choosing one
    occupation of such a group by the words of its name gave wrong answers on real
    postings ("Practical Nurse" -> "veterinary nurse"), so those are left to the title, as are the "all other" codes ("13-1199").

    series: (series, title of the series, SOC code as the table writes it).
    onet: O*NET code -> occupation ids, best first.
    """

    def __init__(self, series: Iterable[tuple[str, str, str]], onet: dict[str, list[str]]):
        self._by_series: dict[str, TitleMatch] = {}
        for number, _title, soc in series:
            soc = soc.strip()
            # "...0" is a group of codes; "...99" is "all other", which names no occupation
            if not re.fullmatch(r"\d\d-\d{4}", soc) or soc.endswith(("0", "99")):
                continue
            ids = onet.get(f"{soc}.00")
            if ids:
                self._by_series[number] = TitleMatch(ids[0], "series", 1.0)

    def match(self, codes: Sequence[str]) -> TitleMatch | None:
        found = [self._by_series[c] for c in codes if c in self._by_series]
        return found[0] if len(found) == 1 else None  # several series: an interdisciplinary posting

    def __len__(self) -> int:
        return len(self._by_series)


def onet_occupations(aliases: Iterable[tuple[str, str, str]], crosswalk: Iterable) -> dict[str, list[str]]:
    """O*NET code -> the map's occupation ids for it, best first.

    aliases: (occupation id, source, source code) of the map's occupation labels.
    crosswalk: the rows of the ESCO-O*NET crosswalk (unify.parse_crosswalk).
    An O*NET occupation that was added to the map as itself comes first, then the ESCO
    occupations the crosswalk calls an exact match, then the close ones, then the rest.
    """
    from .unify import isco_id

    own: dict[str, set[str]] = {}
    matched: dict[str, set[str]] = {}
    by_source_code: dict[str, str] = {}
    for occupation_id, source, code in aliases:
        if source == "onet":
            own.setdefault(code, set()).add(occupation_id)
        elif source == "onet-match":
            matched.setdefault(code, set()).add(occupation_id)
        elif source == "esco" and code:
            by_source_code[code] = occupation_id
    ranked: dict[str, list[tuple[int, int, str]]] = {}
    for position, row in enumerate(crosswalk):
        target = isco_id(row.target) if row.is_isco else by_source_code.get(row.target)
        if target:
            rank = 0 if row.match == "exactMatch" else 1 if row.match == "closeMatch" else 2
            ranked.setdefault(row.onet_code, []).append((rank + (3 if row.is_isco else 0), position, target))
    found: dict[str, list[str]] = {}
    for code in sorted(set(own) | set(matched) | set(ranked)):
        ids = sorted(own.get(code, ()))
        ids += [t for _, _, t in sorted(ranked.get(code, ())) if t not in ids]
        ids += [t for t in sorted(matched.get(code, ())) if t not in ids]
        found[code] = ids
    return found


def read_series(path: Path) -> list[tuple[str, str, str]]:
    import csv

    with open(path, newline="", encoding="utf-8") as f:
        return [(row["series"], row["series_title"], row["soc_2018"]) for row in csv.DictReader(f)]


# ---------------------------------------------------------------- skills

_WORD = re.compile(r"[A-Za-z0-9][A-Za-z0-9+#]*(?:[.'’/-][A-Za-z0-9+#]+)*")
_SENTENCE_END = frozenset(".!?:;•·*-–—")

# Product names that are also ordinary capitalised words in a posting.
_AMBIGUOUS_NAMES = frozenset(
    "Access Word Teams Go Target Notes Pages Numbers Project Publisher Office Windows Swift Chef Puppet "
    "Spark Hive Pig Ant Slack Box Square Indeed Monster Compass Focus Impact Insight Vision Bridge Canvas "
    "Scratch Basic Simple Smart Express Passport Workday Outlook Edge Chrome Safari Zoom Flash Director "
    "Premier Elements Fusion Unity Maya Nuke Houdini Blender Sketch Figma Notion Mercury Eclipse Atom "
    "Federal State National Agency Department Veterans Army Navy".split()
)


def _singular(word: str) -> str:
    """The word without a plural ending. Nothing more is cut: with "-ing" and "-ation" gone,
    "managing programs" would read as "manage programming"."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 4 and word.endswith(("ses", "xes", "ches", "shes")):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def _phrase_key(words: Iterable[str]) -> tuple[str, ...]:
    return tuple(_singular(w) for w in words)


def _is_proper(label: str) -> bool:
    """Written like a product or a standard: with a capital or a digit somewhere."""
    return any(c.isupper() or c.isdigit() for c in label)


class SkillMatcher:
    """Finds the skills a text mentions by name.

    labels: (skill id, label, kind, is the skill's own name) for every English label.

    Only a skill's own name counts, and of its other labels only those written like a
    product or a standard ("MS Excel"): the other labels of ESCO are loose paraphrases
    ("provide documents" for "provide technical documentation") that ordinary sentences
    contain by chance.

    A name of several words matches whatever its capitalisation, singular or plural
    ("spreadsheets software" and "Spreadsheet Software"), with the words in the same order.
    A one-word name matches only when it can hardly mean anything else: written with
    capitals, digits or signs and appearing exactly so ("SQL", "C++", "JavaScript"), a
    capitalised tool name away from the start of a sentence ("Tableau"), or the name of
    a field of knowledge written in lower case ("accounting", but not O*NET's broad
    "Administrative" or "Design").
    """

    def __init__(self, labels: Iterable[tuple[str, str, str, bool]]):
        phrases: dict[tuple[str, ...], set[str]] = {}
        named: dict[tuple[str, ...], str] = {}
        self._exact: dict[str, str] = {}  # one word, as written
        self._plain: dict[str, str] = {}  # one word, any capitalisation
        for skill_id, label, kind, is_name in sorted(labels):
            bare = re.sub(r"\s*\([^)]*\)", "", label).strip()
            words = _WORD.findall(bare)
            if not words or len(words) > MAX_PHRASE_WORDS or not (is_name or _is_proper(bare)):
                continue
            if len(words) > 1:
                key = _phrase_key(w.lower() for w in words)
                phrases.setdefault(key, set()).add(skill_id)
                if is_name:
                    named.setdefault(key, skill_id)
                continue
            word = words[0]
            if not is_name or word != bare or len(word) < 2 or word in _AMBIGUOUS_NAMES:
                continue
            marked = word[1:].lower() != word[1:] or not word.isalpha()
            if marked or (word[0].isupper() and kind == "tool"):
                self._exact.setdefault(word, skill_id)
            elif kind == "knowledge" and word.islower() and len(word) >= 5:
                self._plain.setdefault(word.lower(), skill_id)
        # A phrase that several skills share means the one it is the name of, or nothing.
        self._phrases = {
            key: (next(iter(ids)) if len(ids) == 1 else named.get(key)) for key, ids in phrases.items()
        }
        self._phrases = {key: skill_id for key, skill_id in self._phrases.items() if skill_id}
        self._longest = max((len(key) for key in self._phrases), default=1)

    def find(self, text: str) -> set[str]:
        found: set[str] = set()
        for line in text.split("\n"):
            tokens = [(m.group(), m.start()) for m in _WORD.finditer(line)]
            stems = [_singular(word.lower()) for word, _ in tokens]
            for i, (word, start) in enumerate(tokens):
                for size in range(min(self._longest, len(tokens) - i), 1, -1):
                    skill_id = self._phrases.get(tuple(stems[i : i + size]))
                    if skill_id:
                        found.add(skill_id)
                        break
                if word in self._exact:
                    before = line[:start].rstrip()
                    inner_mark = word[1:].lower() != word[1:] or not word.isalpha()
                    if inner_mark or (before and before[-1] not in _SENTENCE_END):
                        found.add(self._exact[word])
                elif word.lower() in self._plain:
                    found.add(self._plain[word.lower()])
        return found


# ---------------------------------------------------------------- files


def month_file(directory: Path, source: str, month: str) -> Path:
    return directory / f"{source}-{month}.jsonl.gz"


def write_month(path: Path, postings: Iterable[Posting]) -> int:
    """Writes the postings of one month, in a fixed order so the same postings give the same file."""
    rows = sorted(postings, key=lambda p: p.source_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as out:
        for posting in rows:
            record = asdict(posting) | {"opened": posting.opened.isoformat(), "closed": posting.closed and posting.closed.isoformat()}
            out.write((json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8"))
    return len(rows)


def read_month(path: Path) -> Iterator[Posting]:
    with gzip.open(path, "rt", encoding="utf-8") as lines:
        for line in lines:
            row = json.loads(line)
            yield Posting(
                source=row["source"],
                source_id=row["source_id"],
                title=row["title"],
                opened=dt.date.fromisoformat(row["opened"]),
                closed=dt.date.fromisoformat(row["closed"]) if row.get("closed") else None,
                employer=row.get("employer", ""),
                codes=tuple(row.get("codes", ())),
                url=row.get("url", ""),
                text=row.get("text", ""),
            )


# ---------------------------------------------------------------- counting


@dataclass
class MonthStats:
    source: str
    month: str
    postings: int = 0
    with_occupation: int = 0
    with_skills: int = 0
    # title key -> [title as most often written, postings, match]
    titles: dict[str, list] = field(default_factory=dict)
    occupations: Counter = field(default_factory=Counter)
    pairs: Counter = field(default_factory=Counter)  # (occupation id or '', skill id) -> postings
    skills: Counter = field(default_factory=Counter)


def count_month(
    source: str,
    month: str,
    postings: Iterable[Posting],
    occupations: OccupationMatcher,
    skills: SkillMatcher,
    series: SeriesMatcher | None = None,
) -> MonthStats:
    """Counts one month. The occupation of a posting is the one its title names by a
    known label; failing that, the one of its occupational series; failing that, the
    one whose name is closest to the title in meaning."""
    rows = list(postings)
    matches = occupations.match([p.title for p in rows])
    stats = MonthStats(source, month)
    spellings: dict[str, Counter] = {}
    title_matches: dict[str, Counter] = {}
    for posting in rows:
        stats.postings += 1
        match = matches.get(posting.title)
        if series and (match is None or match.method == "meaning"):
            match = series.match(posting.codes) or match
        key = (title_keys(posting.title) or [posting.title.lower()])[0]
        spellings.setdefault(key, Counter())[posting.title] += 1
        title_matches.setdefault(key, Counter())[match] += 1
        entry = stats.titles.setdefault(key, ["", 0, match])
        entry[1] += 1
        occupation_id = match.occupation_id if match else ""
        if match:
            stats.with_occupation += 1
            stats.occupations[occupation_id] += 1
        mentioned = skills.find(f"{posting.title}\n{posting.text}")
        if mentioned:
            stats.with_skills += 1
        for skill_id in mentioned:
            stats.skills[skill_id] += 1
            stats.pairs[(occupation_id, skill_id)] += 1
    for key, counter in spellings.items():
        stats.titles[key][0] = sorted(counter.items(), key=lambda item: (-item[1], item[0]))[0][0]
        # one title can come with different series: the title keeps its most common occupation
        ranked = sorted(title_matches[key].items(), key=lambda item: (-item[1], item[0] is None, str(item[0])))
        stats.titles[key][2] = ranked[0][0]
    return stats


# ---------------------------------------------------------------- database


def load_labels(conn) -> tuple[list[tuple[str, str, bool]], list[tuple[str, str, str, bool]]]:
    """The English labels of the current map: occupations, then skills."""
    with conn.cursor() as cur:
        cur.execute(
            """SELECT o.id, a.label, a.label = o.name_en FROM alias a JOIN occupation o ON o.id = a.target_id
               WHERE a.target_type = 'occupation' AND a.lang = 'en'
               UNION SELECT id, name_en, true FROM occupation"""
        )
        occupation_labels = [tuple(row) for row in cur.fetchall()]
        cur.execute(
            """SELECT s.id, a.label, s.kind, a.label = s.name_en FROM alias a JOIN skill s ON s.id = a.target_id
               WHERE a.target_type = 'skill' AND a.lang = 'en'
               UNION SELECT id, name_en, kind, true FROM skill"""
        )
        skill_labels = [tuple(row) for row in cur.fetchall()]
    return occupation_labels, skill_labels


def load_snapshot_labels(directory: Path):
    """The same labels (and the names by id) from a map snapshot, for counting without a database."""
    from . import snapshot

    tables = snapshot.read(directory).tables
    columns = lambda table: [dict(zip(snapshot.TABLES[table], row)) for row in tables[table]]  # noqa: E731
    occupations = {row["id"]: row["name_en"] for row in columns("occupations")}
    skills = {row["id"]: (row["name_en"], row["kind"]) for row in columns("skills")}
    occupation_labels = [(i, name, True) for i, name in occupations.items()]
    skill_labels = [(i, name, kind, True) for i, (name, kind) in skills.items()]
    for alias in columns("aliases"):
        target, label = alias["target_id"], alias["label"]
        if alias["lang"] != "en":
            continue
        if alias["target_type"] == "occupation" and target in occupations:
            occupation_labels.append((target, label, label == occupations[target]))
        elif alias["target_type"] == "skill" and target in skills:
            skill_labels.append((target, label, skills[target][1], label == skills[target][0]))
    names = occupations | {i: name for i, (name, _) in skills.items()}
    return occupation_labels, skill_labels, names


def load_aliases(conn) -> list[tuple[str, str, str]]:
    """(occupation id, source, source code) of the occupation labels that carry a source code."""
    with conn.cursor() as cur:
        cur.execute(
            """SELECT DISTINCT target_id, source, source_code FROM alias
               WHERE target_type = 'occupation' AND source IN ('onet', 'onet-match', 'esco') AND source_code IS NOT NULL"""
        )
        return [tuple(row) for row in cur.fetchall()]


def load_snapshot_aliases(directory: Path) -> list[tuple[str, str, str]]:
    from . import snapshot

    columns = snapshot.TABLES["aliases"]
    rows = (dict(zip(columns, row)) for row in snapshot.read(directory).tables["aliases"])
    return sorted(
        {(r["target_id"], r["source"], r["source_code"]) for r in rows if r["target_type"] == "occupation" and r["source_code"]}
    )


def write_stats(conn, stats: MonthStats, archive: str, content_hash: str) -> None:
    """Replaces one month of one source."""
    month = dt.date.fromisoformat(f"{stats.month}-01")
    key = (stats.source, month)
    with conn.cursor() as cur:
        for table in ("posting_title", "posting_occupation", "posting_skill", "posting_batch"):
            cur.execute(f"DELETE FROM {table} WHERE source = %s AND month = %s", key)
        cur.execute(
            """INSERT INTO posting_batch (source, month, postings, with_occupation, with_skills, archive, content_hash, method)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            (*key, stats.postings, stats.with_occupation, stats.with_skills, archive, content_hash, METHOD),
        )
        cur.executemany(
            """INSERT INTO posting_title (source, month, title_key, title, postings, occupation_id, match, score)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            [
                (*key, title_key, title, count, m and m.occupation_id, m and m.method, m and m.score)
                for title_key, (title, count, m) in sorted(stats.titles.items())
            ],
        )
        cur.executemany(
            "INSERT INTO posting_occupation (source, month, occupation_id, postings) VALUES (%s, %s, %s, %s)",
            [(*key, occupation_id, count) for occupation_id, count in sorted(stats.occupations.items())],
        )
        cur.executemany(
            "INSERT INTO posting_skill (source, month, occupation_id, skill_id, postings) VALUES (%s, %s, %s, %s, %s)",
            [
                (*key, occupation_id, skill_id, count)
                for (occupation_id, skill_id), count in sorted(stats.pairs.items())
                if count >= MIN_PAIR_POSTINGS
            ],
        )
    conn.commit()


# ---------------------------------------------------------------- commands


def _months(directory: Path) -> list[tuple[str, str, Path]]:
    found = []
    for path in sorted(directory.glob("*.jsonl.gz")):
        match = re.fullmatch(r"(.+)-(\d{4}-\d{2})\.jsonl\.gz", path.name)
        if match:
            found.append((match.group(1), match.group(2), path))
    return found


def collect(args: argparse.Namespace) -> None:
    from . import usajobs

    sources = {"usajobs": usajobs.collect}
    by_month: dict[str, list[Posting]] = {}
    for posting in sources[args.source](args.start, args.end):
        by_month.setdefault(posting.month, []).append(posting)
    if not by_month:
        raise SystemExit(f"{args.source}: no postings opened from {args.start} to {args.end}")
    for month, postings in sorted(by_month.items()):
        path = month_file(args.out, args.source, month)
        count = write_month(path, postings)
        with_text = sum(1 for p in postings if p.text)
        print(f"{args.source} {month}: {count} postings ({with_text} with text), {path.stat().st_size / 1e6:.1f} MB")


def extract(args: argparse.Namespace) -> None:
    months = _months(args.dir)
    if not months:
        raise SystemExit(f"no monthly files in {args.dir}")
    conn = None
    if args.map:
        occupation_labels, skill_labels, names = load_snapshot_labels(args.map)
        aliases = load_snapshot_aliases(args.map)
    else:
        import psycopg

        conn = psycopg.connect(os.environ["DATABASE_URL"])
        occupation_labels, skill_labels = load_labels(conn)
        names = _names(conn)
        aliases = load_aliases(conn)
    print(f"labels: {len(occupation_labels)} of occupations, {len(skill_labels)} of skills")
    occupations = OccupationMatcher(occupation_labels, Vectors(args.vectors))
    skills = SkillMatcher(skill_labels)
    series = None
    if args.series and args.crosswalk:
        from .unify import parse_crosswalk

        series = SeriesMatcher(read_series(args.series), onet_occupations(aliases, parse_crosswalk(args.crosswalk)))
        print(f"occupational series with an occupation: {len(series)}")
    for source, month, path in months:
        stats = count_month(source, month, read_month(path), occupations, skills, series if source == "usajobs" else None)
        if conn is not None and not args.dry_run:
            write_stats(conn, stats, path.name, hashlib.sha256(path.read_bytes()).hexdigest())
        _print_month(stats, names)
    if conn is not None:
        conn.close()


def _names(conn) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute("SELECT id, name_en FROM occupation UNION ALL SELECT id, name_en FROM skill")
        return dict(cur.fetchall())


def _print_month(stats: MonthStats, names: dict[str, str], top: int = 25) -> None:
    share = lambda part: f"{part / stats.postings:.0%}" if stats.postings else "-"  # noqa: E731
    print(f"\n== {stats.source} {stats.month}: {stats.postings} postings, {len(stats.titles)} different titles")
    print(f"occupation found for {stats.with_occupation} ({share(stats.with_occupation)}), skills found in {stats.with_skills} ({share(stats.with_skills)})")
    print("most common occupations:")
    for occupation_id, count in stats.occupations.most_common(top):
        print(f"  {count:6d}  {names.get(occupation_id, occupation_id)}")
    print("most common skills:")
    for skill_id, count in stats.skills.most_common(top * 2):
        print(f"  {count:6d}  {names.get(skill_id, skill_id)}")
    methods = Counter()
    for _, count, match in stats.titles.values():
        methods[match.method if match else "none"] += count
    print("postings by how their title was matched (by the title's most common match): " + ", ".join(f"{k} {v}" for k, v in sorted(methods.items())))
    for method, heading in (("series", "titles matched by occupational series"), ("meaning", "titles matched by meaning")):
        print(f"{heading} (check these):")
        chosen = [(c, t, m) for t, c, m in stats.titles.values() if m and m.method == method]
        for count, title, match in sorted(chosen, key=lambda row: (-row[0], row[1]))[: top * 2 if method == "series" else top]:
            print(f"  {count:6d}  {title}  ->  {names.get(match.occupation_id, match.occupation_id)}  ({match.score:.2f})")
    print("most common titles without an occupation:")
    unmatched = [(c, t) for t, c, m in stats.titles.values() if not m]
    for count, title in sorted(unmatched, key=lambda row: (-row[0], row[1]))[:top]:
        print(f"  {count:6d}  {title}")


def report(args: argparse.Namespace) -> None:
    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT source, to_char(month, 'YYYY-MM'), postings, with_occupation, with_skills, method FROM posting_batch ORDER BY 1, 2")
        print("source   month    postings  occupation  skills  method")
        for row in cur.fetchall():
            print("  ".join(str(value) for value in row))
        cur.execute(
            """SELECT 'posting_title', count(*) FROM posting_title UNION ALL SELECT 'posting_occupation', count(*) FROM posting_occupation
               UNION ALL SELECT 'posting_skill', count(*) FROM posting_skill"""
        )
        for table, count in cur.fetchall():
            print(f"{table}: {count} rows")
        cur.execute("SELECT pg_size_pretty(pg_database_size(current_database()))")
        print(f"database size: {cur.fetchone()[0]}")
        cur.execute(
            """SELECT relname, pg_size_pretty(pg_total_relation_size(oid)) FROM pg_class
               WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace
               ORDER BY pg_total_relation_size(oid) DESC LIMIT 12"""
        )
        print("largest tables:")
        for table, size in cur.fetchall():
            print(f"  {size:>10}  {table}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)

    c = commands.add_parser("collect", help="download the postings that opened in a period")
    c.add_argument("--source", choices=["usajobs"], default="usajobs")
    c.add_argument("--from", dest="start", type=dt.date.fromisoformat, required=True)
    c.add_argument("--to", dest="end", type=dt.date.fromisoformat, required=True)
    c.add_argument("--out", type=Path, default=Path("data/postings"))
    c.set_defaults(run=collect)

    e = commands.add_parser("extract", help="count occupations and skills in the monthly files")
    e.add_argument("--dir", type=Path, default=Path("data/postings"))
    e.add_argument("--vectors", default=MODEL, help='"hash" where the model cannot be downloaded')
    e.add_argument("--dry-run", action="store_true", help="count and print, write nothing")
    e.add_argument("--series", type=Path, help="table of federal occupational series and SOC codes (sources/opm-series-soc-2022.csv)")
    e.add_argument("--crosswalk", type=Path, help="the ESCO-O*NET crosswalk file, needed with --series")
    e.add_argument("--map", type=Path, help="take the labels from a map snapshot folder instead of the database (prints only)")
    e.set_defaults(run=extract)

    r = commands.add_parser("report", help="what the database holds")
    r.set_defaults(run=report)

    args = parser.parse_args()
    if getattr(args, "vectors", None) == "hash":
        from .vectors import HASH

        args.vectors = HASH
    args.run(args)


if __name__ == "__main__":
    main()
