"""Reads past and current job announcements from USAJOBS, the United States government's job site.

Two public endpoints are used, neither of which needs a key:

- /api/historicjoa: one row per announcement (title, agency, dates, occupational series)
- /api/historicjoa/announcementtext: the long texts of the same announcements

The terms of service (https://developer.usajobs.gov/guides/terms-of-service) allow this
public data to be copied, stored, analysed and redistributed, and ask that USAJOBS is
named as the source and that results are not presented as official.
"""

import datetime as dt
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterator

from .postings import Posting, clean_text

SOURCE = "usajobs"
BASE = "https://data.usajobs.gov"
LIST_PATH = "/api/historicjoa"
TEXT_PATH = "/api/historicjoa/announcementtext"
USER_AGENT = "myjob-pipeline (occupation and skill statistics)"

# The parts of an announcement that describe the work and what it asks of a person.
# The rest (how to apply, benefits, required documents) says nothing about skills.
TEXT_FIELDS = (
    "summary",
    "duties",
    "majorDutiesList",
    "requirementsQualifications",
    "requirementsEducation",
)

# Wording that most announcements carry and that reads like a skill without being one.
_BOILERPLATE = re.compile(
    r"Office of Personnel Management|E-Verify|application process|Public Law|Selective Service", re.IGNORECASE
)

Fetch = Callable[[str], dict]


def http_get(url: str, attempts: int = 7) -> dict:
    """One JSON response, retried with growing pauses when the server is busy or the line drops."""
    for attempt in range(attempts):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == attempts - 1:
                raise
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            if attempt == attempts - 1:
                raise
        time.sleep(5 * 2**attempt)
    raise AssertionError("unreachable")


def _field(row: dict, name: str):
    """A field by name whatever its capitalisation (the API documents both forms)."""
    if name in row:
        return row[name]
    lowered = name.lower()
    for key, value in row.items():
        if key.lower() == lowered:
            return value
    return None


def pages(path: str, params: dict[str, str], fetch: Fetch = http_get, pause: float = 0.5) -> Iterator[list[dict]]:
    """Every page of a listing, following the link (or the token) to the next page."""
    url = f"{BASE}{path}?{urllib.parse.urlencode(params)}"
    seen: set[str] = set()
    while url and url not in seen:
        seen.add(url)
        body = fetch(url)
        yield _field(body, "data") or []
        paging = _field(body, "paging") or {}
        following = _field(paging, "next")
        token = _field(_field(paging, "metadata") or {}, "continuationToken")
        if following:
            url = urllib.parse.urljoin(BASE, following)
        elif token:
            url = f"{BASE}{path}?{urllib.parse.urlencode({**params, 'continuationtoken': token})}"
        else:
            url = ""
        if url and pause:
            time.sleep(pause)


def _date(value) -> dt.date | None:
    if not value:
        return None
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _series(row: dict) -> tuple[str, ...]:
    codes = [str(_field(c, "series") or "").strip() for c in _field(row, "jobCategories") or [] if isinstance(c, dict)]
    return tuple(sorted({c for c in codes if c}))


def to_posting(row: dict, texts: dict | None) -> Posting | None:
    """One announcement from its listing row and, when there is one, its row of texts."""
    number = _field(row, "usajobsControlNumber")
    title = str(_field(row, "positionTitle") or "").strip()
    opened = _date(_field(row, "positionOpenDate"))
    if not number or not title or not opened:
        return None
    parts = [_BOILERPLATE.sub(" ", clean_text(str(_field(texts, name) or ""))) for name in TEXT_FIELDS] if texts else []
    return Posting(
        source=SOURCE,
        source_id=str(number),
        title=title,
        opened=opened,
        closed=_date(_field(row, "positionCloseDate")),
        employer=str(_field(row, "hiringAgencyName") or _field(row, "hiringDepartmentName") or "").strip(),
        codes=_series(row),
        url=f"https://www.usajobs.gov/job/{number}",
        text="\n\n".join(p for p in parts if p),
    )


def day_windows(start: dt.date, end: dt.date, days: int) -> Iterator[tuple[dt.date, dt.date]]:
    while start <= end:
        last = min(start + dt.timedelta(days=days - 1), end)
        yield start, last
        start = last + dt.timedelta(days=1)


def collect(start: dt.date, end: dt.date, fetch: Fetch = http_get, pause: float = 0.5, days: int = 1) -> Iterator[Posting]:
    """Announcements that opened from start to end, both included, one day at a time.

    The texts of one day take the server 15 to 20 seconds per page; asked for three days
    at once it gives up after 30 seconds with "503 Service Unavailable".
    """
    seen: set[str] = set()
    for first, last in day_windows(start, end, days):
        window = {"StartPositionOpenDate": first.isoformat(), "EndPositionOpenDate": last.isoformat()}
        texts: dict[str, dict] = {}
        for page in pages(TEXT_PATH, window, fetch, pause):
            for row in page:
                texts[str(_field(row, "usajobsControlNumber"))] = row
        for page in pages(LIST_PATH, window, fetch, pause):
            for row in page:
                posting = to_posting(row, texts.get(str(_field(row, "usajobsControlNumber"))))
                if posting and posting.source_id not in seen:
                    seen.add(posting.source_id)
                    yield posting
