"""Pure text helpers for accent-insensitive search, fuzzy matching and highlighting.

Everything here is local (no extensions, no network) so the same behaviour holds on
PostgreSQL, SQLite and air-gapped installs.
"""

from __future__ import annotations

import difflib
import unicodedata
from collections.abc import Iterable

MAX_QUERY_TOKENS = 6
MIN_FUZZY_TOKEN_LENGTH = 3
FUZZY_CUTOFF = 0.74
MAX_VARIANTS_PER_TOKEN = 3


def _fold_char(char: str) -> str:
    """Fold one character to a single lowercase unaccented one (length preserving)."""
    base = "".join(c for c in unicodedata.normalize("NFKD", char) if not unicodedata.combining(c))
    base = base.lower()
    if len(base) != 1:
        base = char.lower() if len(char.lower()) == 1 else " "
    return base if base.isalnum() else " "


def fold(text: str | None) -> str:
    """Lowercase, strip accents and turn punctuation into spaces (same length as input)."""
    return "".join(_fold_char(c) for c in text or "")


def normalize(text: str | None) -> str:
    """``fold`` with whitespace collapsed; this is what ``search_text`` stores."""
    return " ".join(fold(text).split())


def build_search_text(*parts: str | Iterable[str] | None) -> str:
    """Normalized haystack from titles and other searchable strings."""
    flat: list[str] = []
    for part in parts:
        if part is None:
            continue
        if isinstance(part, str):
            flat.append(part)
        else:
            flat.extend(str(p) for p in part if p)
    return normalize(" ".join(flat))


def tokenize(query: str | None) -> list[str]:
    """Folded query tokens (at most ``MAX_QUERY_TOKENS``)."""
    return normalize(query).split()[:MAX_QUERY_TOKENS]


def escape_like(token: str) -> str:
    """Escape LIKE wildcards (use with ``escape='\\\\'``)."""
    return token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def vocabulary(texts: Iterable[str | None]) -> set[str]:
    """Distinct folded words in ``texts``."""
    words: set[str] = set()
    for text in texts:
        if text:
            words.update(normalize(text).split())
    return words


def correct_tokens(tokens: list[str], words: Iterable[str]) -> dict[str, list[str]]:
    """Map each token to up to ``MAX_VARIANTS_PER_TOKEN`` close vocabulary words.

    Tokens that already are a vocabulary word keep only themselves.
    """
    pool = list(words)
    known = set(pool)
    out: dict[str, list[str]] = {}
    for token in tokens:
        if token in known or len(token) < MIN_FUZZY_TOKEN_LENGTH:
            out[token] = [token]
            continue
        close = difflib.get_close_matches(
            token, pool, n=MAX_VARIANTS_PER_TOKEN, cutoff=FUZZY_CUTOFF
        )
        out[token] = close or [token]
    return out


def highlight_ranges(text: str | None, tokens: Iterable[str]) -> list[list[int]]:
    """``[start, end)`` ranges of ``text`` matching any token, merged and sorted."""
    if not text:
        return []
    folded = fold(text)
    spans: list[tuple[int, int]] = []
    for token in {t for t in tokens if t}:
        start = folded.find(token)
        while start != -1:
            spans.append((start, start + len(token)))
            start = folded.find(token, start + len(token))
    spans.sort()
    merged: list[list[int]] = []
    for start, end in spans:
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged
