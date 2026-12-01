"""Catalog UX endpoints: search/facets, variants, components, admin edits, photos, mirror."""

from __future__ import annotations

import hashlib
from collections.abc import AsyncGenerator
from pathlib import Path

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog_image import CatalogImage
from api.models.user import User
from api.services import catalog_image_service as cis
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_search_service import invalidate_cache
from core.config import Settings, get_settings
from core.reference_data import ensure_reference_data
from main import app
from tests.catalog_v2 import GROUP, envelope, png_bytes, vinyl_envelope

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
def upload_dir(tmp_path: Path) -> Path:
    return tmp_path / "uploads"


@pytest.fixture()
async def client(upload_dir: Path) -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: Settings(UPLOAD_DIR=str(upload_dir))
    async with _Session() as s:
        svc = CatalogImportService(s)
        await svc.execute(envelope(), is_official=True)
        await svc.execute(vinyl_envelope(), is_official=True)
        await ensure_reference_data(s)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_settings, None)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _search(client: AsyncClient, **params) -> dict:
    r = await client.get("/api/catalog-search/items", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _titles(data: dict) -> list[str]:
    return [i["title"] for i in data["items"]]


# ----------------------------------------------------------------------
# Search + facets
# ----------------------------------------------------------------------


async def test_global_search_all_catalogs_with_cover_and_pagination(client: AsyncClient) -> None:
    data = await _search(client, limit=2)
    assert data["total"] == 6 and len(data["items"]) == 2
    page2 = await _search(client, limit=2, skip=2)
    assert {i["id"] for i in data["items"]}.isdisjoint({i["id"] for i in page2["items"]})
    tetris = next(i for i in (await _search(client, q="tetris"))["items"] if i["region"] == "NA")
    assert tetris["cover_url"] == "https://img.example.test/tetris-na.png"
    assert tetris["catalog_name"] == "Game Boy" and tetris["kind"] == "videogame"
    assert tetris["image_count"] == 2


async def test_text_search_is_multi_token_and_escaped(client: AsyncClient) -> None:
    assert _titles(await _search(client, q="pokemon red")) == ["Pokémon Red"]  # accent-insensitive
    assert _titles(await _search(client, q="Pok red")) == ["Pokémon Red"]
    assert (await _search(client, q="100%"))["total"] == 0


async def test_filter_by_kind_and_kind_specific_facets(client: AsyncClient) -> None:
    games = await _search(client, kind="videogame", facets="kind,brand,platform,region,year")
    assert games["total"] == 4
    assert {f["value"]: f["count"] for f in games["facets"]["platform"]} == {
        "Game Boy": 3, "Game Boy Color": 1,
    }
    music = await _search(client, kind="music_vinyl", facets="country,label,format,year")
    assert music["total"] == 2
    assert {f["value"] for f in music["facets"]["country"]} == {"US", "UK"}
    assert {f["value"] for f in music["facets"]["label"]} == {"Columbia", "Blue Note"}
    assert music["year_range"] == {"min": 1957, "max": 1959}


async def test_facet_counts_ignore_their_own_filter(client: AsyncClient) -> None:
    data = await _search(client, kind="videogame", facets="kind")
    kinds = {f["value"]: f["count"] for f in data["facets"]["kind"]}
    assert kinds == {"videogame": 4, "music_vinyl": 2}  # music still offered


async def test_year_range_and_region_token_filters(client: AsyncClient) -> None:
    data = await _search(client, year_min=1989, year_max=1990, facets="year")
    assert sorted(_titles(data)) == ["Tetris", "Tetris"]
    assert data["year_range"] == {"min": 1957, "max": 1998}  # ignores its own filter
    pal = await _search(client, region="PAL", facets="region")
    assert sorted(_titles(pal)) == ["Pokémon Red", "Tetris"]
    regions = {f["value"]: f["count"] for f in (await _search(client, facets="region"))["facets"]["region"]}
    assert regions == {"NA": 3, "PAL": 2}


async def test_brand_and_language_and_unlicensed_filters(client: AsyncClient) -> None:
    assert (await _search(client, brand="Blue Note"))["total"] == 2
    fr = await _search(client, language="Fr", facets="language")
    assert _titles(fr) == ["Tetris"]
    langs = {f["value"] for f in (await _search(client, facets="language"))["facets"]["language"]}
    assert {"En", "Fr"} <= langs
    unl = await _search(client, unlicensed="true", facets="unlicensed")
    assert _titles(unl) == ["Bible Adventures"]
    assert unl["facets"]["unlicensed"] == {"unlicensed": 1}
    assert (await _search(client, unlicensed="false", kind="videogame"))["total"] == 3


async def test_inside_catalog_filters_and_sorting(client: AsyncClient) -> None:
    catalogs = (await client.get("/api/catalogs")).json()
    gb = next(c for c in catalogs if c["name"] == "Game Boy")
    data = await _search(
        client, catalog_id=gb["id"], platform="Game Boy", sort="year_desc",
        facets="platform,variation,genre,publisher,developer,language,region,year,unlicensed",
    )
    assert _titles(data) == ["Bible Adventures", "Tetris", "Tetris"]
    assert [i["release_year"] for i in data["items"]] == [1991, 1990, 1989]
    assert data["facets"]["variation"] == [{"value": "Rev A", "count": 1}]
    assert {f["value"] for f in data["facets"]["genre"]} == {"Puzzle", "Adventure"}
    assert {f["value"] for f in data["facets"]["platform"]} == {"Game Boy", "Game Boy Color"}
    asc = await _search(client, catalog_id=gb["id"], sort="year_asc", with_facets=False)
    assert asc["items"][0]["release_year"] == 1989 and asc["total"] == 4


async def test_cover_prefers_local_mirror_when_available(client: AsyncClient) -> None:
    url = "https://img.example.test/tetris-na.png"
    digest = cis.url_hash(url)
    async with _Session() as s:
        s.add(CatalogImage(url_hash=digest, source_url=url, status="done", size_bytes=10))
        await s.commit()
    data = await _search(client, q="tetris", region="NA")
    assert data["items"][0]["cover_local_url"] == f"/uploads/catalog/{digest[:2]}/{digest}.webp"
    other = await _search(client, q="Pok")
    assert other["items"][0]["cover_local_url"] is None


# ----------------------------------------------------------------------
# Variants / components / reading
# ----------------------------------------------------------------------


async def _item_id(client: AsyncClient, title: str, region: str) -> str:
    items = (await _search(client, q=title, region=region))["items"]
    return items[0]["id"]


async def test_variants_lists_every_edition_of_the_group(client: AsyncClient) -> None:
    na = await _item_id(client, "Tetris", "NA")
    variants = (await client.get(f"/api/catalog-items/{na}/variants")).json()
    assert [(v["region"], v["is_current"]) for v in variants] == [("NA", True), ("PAL", False)]
    assert variants[0]["platform"] == "Game Boy" and variants[1]["variation"] == "Rev A"
    solo = await _item_id(client, "Pok", "NA/PAL")
    assert (await client.get(f"/api/catalog-items/{solo}/variants")).json() == []
    assert (await client.get("/api/catalog-items/nope/variants")).status_code == 404
    _ = GROUP


async def test_components_fallback_chain(client: AsyncClient) -> None:
    tetris = await _item_id(client, "Tetris", "NA")
    comp = (await client.get(f"/api/catalog-items/{tetris}/components")).json()
    assert comp["source"] == "kind_default"
    assert comp["components"][0] == {
        "key": "cartridge", "name_es": "Cartucho", "name_en": "Cartridge",
        "role": "primary", "default": True,
    }
    vinyl = await _item_id(client, "Kind", "") if False else (await _search(client, q="Kind"))["items"][0]["id"]
    v = (await client.get(f"/api/catalog-items/{vinyl}/components")).json()
    assert v["source"] == "sub_category"  # seeded standard_components for Vinilos
    assert [c["key"] for c in v["components"]][:3] == ["record", "jacket", "inner_sleeve"]
    assert sum(c["role"] == "primary" for c in v["components"]) == 1
    # item override wins
    override = [{"key": "game_key_card", "name_es": "Game-Key Card", "role": "primary", "default": True}]
    assert (await client.put(f"/api/catalog-items/{tetris}", json={"components": override})).status_code == 200
    assert (await client.get(f"/api/catalog-items/{tetris}/components")).json()["source"] == "item"


async def test_item_detail_has_typed_images(client: AsyncClient) -> None:
    tetris = await _item_id(client, "Tetris", "NA")
    item = (await client.get(f"/api/catalog-items/{tetris}")).json()
    assert [i["type"] for i in item["images"]] == ["box_front", "box_back"]
    assert item["images"][0]["local_url"] is None and item["release_year"] == 1989


# ----------------------------------------------------------------------
# Admin writes + photos
# ----------------------------------------------------------------------


async def test_edit_records_edited_fields(client: AsyncClient) -> None:
    tetris = await _item_id(client, "Tetris", "NA")
    r = await client.put(f"/api/catalog-items/{tetris}", json={"title": "Tetris!", "rarity": "rare"})
    assert r.status_code == 200
    assert set(r.json()["custom_fields"]["edited_fields"]) == {"title", "rarity"}
    same = await client.put(f"/api/catalog-items/{tetris}", json={"title": "Tetris!"})
    assert set(same.json()["custom_fields"]["edited_fields"]) == {"title", "rarity"}


async def test_photo_upload_reorder_primary_type_and_delete(client: AsyncClient, upload_dir: Path) -> None:
    tetris = await _item_id(client, "Tetris", "NA")
    files = [
        ("files", ("a.png", png_bytes((10, 20, 30)), "image/png")),
        ("files", ("b.png", png_bytes((90, 80, 70), (300, 300)), "image/png")),
    ]
    r = await client.post(f"/api/catalog-items/{tetris}/photos?type=cartridge", files=files)
    assert r.status_code == 201, r.text
    images = r.json()["images"]
    assert len(images) == 4
    mine = [i for i in images if i["manual"]]
    assert len(mine) == 2 and all(i["type"] == "cartridge" for i in mine)
    stored = mine[0]["url"]
    assert stored.startswith("/uploads/catalog/") and mine[0]["local_url"] == stored
    file = upload_dir / stored.removeprefix("/uploads/")
    from PIL import Image

    with Image.open(file) as img:
        assert img.format == "WEBP" and max(img.size) == 800

    # new primary = the uploaded one, retype it, drop the box_back
    body = {"images": [
        {"url": stored, "type": "box_front", "manual": True},
        {"url": images[0]["url"], "type": images[0]["type"]},
    ]}
    put = await client.put(f"/api/catalog-items/{tetris}/images", json=body)
    assert put.status_code == 200
    out = put.json()
    assert [i["url"] for i in out["images"]] == [stored, images[0]["url"]]
    assert out["cover_local_url"] == stored
    assert {"images", "cover_image_url"} <= set(out["custom_fields"]["edited_fields"])
    # unknown external url rejected, bad type rejected
    bad = await client.put(f"/api/catalog-items/{tetris}/images",
                           json={"images": [{"url": "https://evil.test/x.png", "type": "photo"}]})
    assert bad.status_code == 422
    bad_type = await client.put(f"/api/catalog-items/{tetris}/images",
                                json={"images": [{"url": stored, "type": "nope"}]})
    assert bad_type.status_code == 422
    # deleting everything clears the cover
    empty = await client.put(f"/api/catalog-items/{tetris}/images", json={"images": []})
    assert empty.json()["images"] is None and empty.json()["cover_image_url"] is None


async def test_photo_upload_validation(client: AsyncClient) -> None:
    tetris = await _item_id(client, "Tetris", "NA")
    notimg = await client.post(
        f"/api/catalog-items/{tetris}/photos", files=[("files", ("x.png", b"not an image", "image/png"))]
    )
    assert notimg.status_code == 422
    badtype = await client.post(
        f"/api/catalog-items/{tetris}/photos?type=weird",
        files=[("files", ("x.png", png_bytes(), "image/png"))],
    )
    assert badtype.status_code == 422


# ----------------------------------------------------------------------
# Mirror admin endpoints
# ----------------------------------------------------------------------


async def test_mirror_endpoints_run_and_report(client: AsyncClient, upload_dir: Path, monkeypatch) -> None:
    png = png_bytes()

    def handler(request: httpx.Request) -> httpx.Response:
        if "missing" in request.url.path:
            return httpx.Response(404)
        return httpx.Response(200, content=png, headers={"content-type": "image/png"})

    monkeypatch.setattr(
        cis.ImageMirrorRunner, "_default_client",
        staticmethod(lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))),
    )
    monkeypatch.setenv("IMAGE_MIRROR_ALLOW_PRIVATE", "1")
    monkeypatch.setenv("IMAGE_MIRROR_DELAY_SECONDS", "0")
    monkeypatch.setattr(cis, "async_session_factory", _Session, raising=False)
    monkeypatch.setattr("api.routes.catalog_search.async_session_factory", _Session)
    monkeypatch.setattr("api.routes.catalog_search.get_settings", lambda: Settings(UPLOAD_DIR=str(upload_dir)))
    cis.mirror_runner.reset_state()

    started = await client.post("/api/catalog-images/start")
    assert started.status_code == 200
    await cis.mirror_runner.wait()
    status = (await client.get("/api/catalog-images/status")).json()
    assert status["total"] == 3 and status["done"] == 3 and status["pending"] == 0
    assert status["mirrored_bytes"] > 0 and status["free_bytes"] > 0
    digest = cis.url_hash("https://img.example.test/tetris-na.png")
    assert (upload_dir / "catalog" / digest[:2] / f"{digest}.webp").is_file()
    assert (await client.get("/api/catalog-images/failures")).json() == []
    assert (await client.post("/api/catalog-images/stop")).status_code == 200


# ----------------------------------------------------------------------
# Permissions (real auth: non-admin is read-only)
# ----------------------------------------------------------------------


@pytest.mark.real_auth
async def test_non_admin_is_read_only(client: AsyncClient) -> None:
    tetris = await _item_id_via_user(client)
    normal = User(id="00000000-0000-0000-0000-000000000009", username="bob",
                  password_hash="x", role="user", is_active=True, must_change_password=False)
    app.dependency_overrides[get_current_user] = lambda: normal
    try:
        assert (await client.get(f"/api/catalog-items/{tetris}")).status_code == 200
        assert (await client.get("/api/catalog-search/items")).status_code == 200
        writes = [
            ("put", f"/api/catalog-items/{tetris}", {"json": {"title": "x"}}),
            ("delete", f"/api/catalog-items/{tetris}", {}),
            ("put", f"/api/catalog-items/{tetris}/images", {"json": {"images": []}}),
            ("post", f"/api/catalog-items/{tetris}/photos",
             {"files": [("files", ("a.png", png_bytes(), "image/png"))]}),
            ("post", "/api/catalogs", {"json": {"name": "x", "sub_category_id": "x"}}),
            ("post", "/api/catalog-library/load", {"json": {"catalog_id": "nes"}}),
            ("get", "/api/catalog-images/status", {}),
            ("post", "/api/catalog-images/start", {}),
        ]
        for method, url, kwargs in writes:
            r = await getattr(client, method)(url, **kwargs)
            assert r.status_code == 403, (method, url, r.status_code)
    finally:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.real_auth
async def test_anonymous_cannot_search(client: AsyncClient) -> None:
    assert (await client.get("/api/catalog-search/items")).status_code == 401


async def _item_id_via_user(client: AsyncClient) -> str:
    admin = User(id="00000000-0000-0000-0000-000000000001", username="a",
                 password_hash="x", role="admin", is_active=True, must_change_password=False)
    app.dependency_overrides[get_current_user] = lambda: admin
    try:
        return await _item_id(client, "Tetris", "NA")
    finally:
        app.dependency_overrides.pop(get_current_user, None)


_ = hashlib
