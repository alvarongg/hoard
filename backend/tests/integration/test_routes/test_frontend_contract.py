"""Contract: every (method, path) the frontend sends exists in the backend."""

from __future__ import annotations

import re
from pathlib import Path

from main import app

_FRONTEND_SRC = Path(__file__).resolve().parents[4] / "frontend" / "src"
_CALL = re.compile(
    r"""fetchApi(?:<[^>()]*(?:\([^)]*\))?[^>()]*>)?\(\s*([`"'])(/[^`"']*?)\1\s*,\s*\{\s*method:\s*"(\w+)\"""",
    re.S,
)
_TABLE = re.compile(r"""path:\s*"(/[^"]+)",\s*method:\s*"(\w+)\"""")
_PARAM = re.compile(r"\$\{[^}]*\}")


def _frontend_calls() -> set[tuple[str, str]]:
    calls: set[tuple[str, str]] = set()
    for path in _FRONTEND_SRC.rglob("*.ts*"):
        if ".test." in path.name:
            continue
        for match in _CALL.finditer(path.read_text(encoding="utf-8")):
            raw = _PARAM.sub("{p}", match.group(2)).split("?")[0]
            raw = re.sub(r"(?<=[a-z])\{p\}$", "", raw)  # trailing ${query}
            calls.add((match.group(3).upper(), raw))
        for match in _TABLE.finditer(path.read_text(encoding="utf-8")):
            calls.add((match.group(2).upper(), f"{match.group(1)}/{{p}}"))
    return calls


def _backend_patterns() -> list[tuple[str, re.Pattern[str]]]:
    patterns = []
    for path, operations in app.openapi()["paths"].items():
        if not path.startswith("/api"):
            continue
        regex = re.sub(r"\{[^}]+\}", "[^/]+", path[len("/api"):])
        for method in operations:
            patterns.append((method.upper(), re.compile(f"^{regex}/?$")))
    return patterns


def test_frontend_calls_are_discovered() -> None:
    assert ("PATCH", "/suppliers/{p}") in _frontend_calls()


def test_every_frontend_method_and_path_exists_in_backend() -> None:
    patterns = _backend_patterns()
    missing = [
        (method, path)
        for method, path in sorted(_frontend_calls())
        if not any(m == method and rx.match(path.replace("{p}", "x")) for m, rx in patterns)
    ]
    assert missing == []
