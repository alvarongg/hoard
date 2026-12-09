"""Single normalizer for titles that may carry residual wiki/HTML markup.

Conservative on purpose: only clearly residual marks are removed (unbalanced ``[[``/``]]``
and ``{{``/``}}``, known HTML tags, HTML entities, repeated whitespace). Legitimate text such
as ``[Disc 1]``, ``(Remastered)`` or ``Zelda: Link's Awakening`` is returned untouched.
"""

from __future__ import annotations

import html
import re

_ENTITY = re.compile(r"&(?:[a-zA-Z]{2,8}|#\d{1,6}|#[xX][0-9a-fA-F]{1,5});")
_TAG = re.compile(r"</?(?:span|small|br|sup|sub|nowiki|b|i)\b[^>]*>", re.IGNORECASE)
_PAIR_TOKEN = re.compile(r"\[\[|\]\]|\{\{|\}\}")
_CLOSERS = {"[[": "]]", "{{": "}}"}
_SPACES = re.compile(r"\s+")


def _drop_unbalanced_pairs(text: str) -> str:
    """Remove ``[[``/``{{`` without a closer and ``]]``/``}}`` without an opener."""
    drop: set[int] = set()
    stack: list[tuple[str, int]] = []
    for match in _PAIR_TOKEN.finditer(text):
        token, start = match.group(), match.start()
        if token in _CLOSERS:
            stack.append((token, start))
        elif stack and _CLOSERS[stack[-1][0]] == token:
            stack.pop()
        else:
            drop.add(start)
    drop.update(start for _token, start in stack)
    for start in sorted(drop, reverse=True):
        text = text[:start] + text[start + 2 :]
    return text


def clean_title(value: str) -> str:
    """Return ``value`` without residual markup and with collapsed whitespace."""
    text = _TAG.sub("", value)
    if _ENTITY.search(text):
        text = html.unescape(text)
    text = _drop_unbalanced_pairs(text)
    return _SPACES.sub(" ", text.replace("\xa0", " ")).strip()


def clean_optional_title(value: str | None) -> str | None:
    """``clean_title`` that passes ``None`` through."""
    return None if value is None else clean_title(value)
