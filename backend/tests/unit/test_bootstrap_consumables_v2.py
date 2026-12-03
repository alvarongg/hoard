"""ensure_schema upgrades a v1 consumables table (026) once and keeps later edits."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from core.bootstrap import ensure_schema

V1_TABLE = """CREATE TABLE consumables (
    id CHAR(36) PRIMARY KEY, name VARCHAR(200) NOT NULL, category VARCHAR(100) NOT NULL,
    unit VARCHAR(30) NOT NULL, quantity FLOAT NOT NULL, min_stock FLOAT NOT NULL,
    location_id CHAR(36), notes TEXT, photo_path VARCHAR(1000), deleted_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"""


async def test_ensure_schema_marks_existing_tools_reusable_only_once() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.execute(text(V1_TABLE))
        for ident, category in (("a", "tools"), ("b", "cleaning")):
            await conn.execute(
                text("INSERT INTO consumables (id, name, category, unit, quantity, min_stock) "
                     "VALUES (:i, :i, :c, 'u', 1, 0)"),
                {"i": ident, "c": category},
            )
    await ensure_schema(engine)
    async with engine.begin() as conn:
        rows = (await conn.execute(text(
            "SELECT id, consumes_on_use, expires_on, expiry_warn_days FROM consumables "
            "ORDER BY id"))).all()
        assert [(r[0], bool(r[1]), r[2], r[3]) for r in rows] == [
            ("a", False, None, 30), ("b", True, None, 30)
        ]
        await conn.execute(text("UPDATE consumables SET consumes_on_use = 1 WHERE id = 'a'"))
    await ensure_schema(engine)  # second run must not undo the user's edit
    async with engine.begin() as conn:
        flag = (await conn.execute(text(
            "SELECT consumes_on_use FROM consumables WHERE id = 'a'"))).scalar_one()
    assert bool(flag) is True
    await engine.dispose()
