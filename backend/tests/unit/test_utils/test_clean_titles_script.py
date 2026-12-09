"""Tests for scripts/clean_titles.py (dry-run default, --apply, idempotency, CSV)."""

import csv
import importlib.util
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "clean_titles.py"


def _load_script():
    spec = importlib.util.spec_from_file_location("clean_titles_script", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
async def factory(monkeypatch: pytest.MonkeyPatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    async with maker() as session:
        main = MainCategory(name="Games", slug="games")
        session.add(main)
        await session.flush()
        sub = SubCategory(main_category_id=main.id, name="Switch", slug="switch")
        session.add(sub)
        await session.flush()
        catalog = Catalog(sub_category_id=sub.id, name="Switch")
        session.add(catalog)
        await session.flush()
        for title in ("The Bridge]]", "Final Fantasy VII [Disc 1]", "Eaxus  Controller"):
            session.add(CatalogItem(catalog_id=catalog.id, title=title, custom_fields={}))
        await session.commit()
    monkeypatch.setattr("core.database.async_session_factory", maker)
    yield maker
    await engine.dispose()


async def _titles(maker) -> list[str]:
    async with maker() as session:
        rows = (await session.execute(select(CatalogItem.title))).scalars().all()
    return sorted(rows)


class TestCleanTitlesScript:
    async def test_dry_run_lists_changes_without_writing(self, factory, capsys):
        script = _load_script()
        await script._run(apply=False, csv_path=None)
        assert "2 change(s) found (dry-run)" in capsys.readouterr().out
        assert "The Bridge]]" in await _titles(factory)

    async def test_apply_cleans_titles_saves_csv_and_recomputes_search_text(
        self, factory, tmp_path
    ):
        script = _load_script()
        csv_path = tmp_path / "before.csv"
        await script._run(apply=True, csv_path=str(csv_path))
        assert await _titles(factory) == [
            "Eaxus Controller",
            "Final Fantasy VII [Disc 1]",
            "The Bridge",
        ]
        rows = list(csv.DictReader(csv_path.open(encoding="utf-8")))
        assert {r["before"] for r in rows} == {"The Bridge]]", "Eaxus  Controller"}
        async with factory() as session:
            item = (
                await session.execute(select(CatalogItem).where(CatalogItem.title == "The Bridge"))
            ).scalar_one()
        assert "]]" not in (item.search_text or "")

    async def test_apply_twice_is_idempotent(self, factory, capsys):
        script = _load_script()
        await script._run(apply=True, csv_path=None)
        capsys.readouterr()
        await script._run(apply=True, csv_path=None)
        assert "0 change(s) applied" in capsys.readouterr().out
