"""GET /api/pending describes the entity each pending refers to."""

from __future__ import annotations

from httpx import AsyncClient

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.supplier import Supplier
from api.services.pending_service import PendingService
from tests.integration.test_routes.test_collector_workflow import (  # noqa: F401
    _TestSessionFactory,
    _setup_db,
    client,
)


async def _seed() -> dict[str, str]:
    async with _TestSessionFactory() as s:
        main = MainCategory(name="Videojuegos", slug="videojuegos")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="Famicom", slug="famicom")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="Famicom Games")
        col = Collection(name="Mi Famicom", collection_type="mixed")
        supplier = Supplier(name="Tienda Retro", type="online")
        s.add_all([catalog, col, supplier])
        await s.flush()
        item = CatalogItem(catalog_id=catalog.id, title="Zelda", manufacturer="Nintendo")
        s.add(item)
        await s.flush()
        ci = CollectionItem(collection_id=col.id, catalog_item_id=item.id, condition="good")
        s.add(ci)
        await s.flush()
        svc = PendingService(s)
        await svc.open("catalog_item", item.id, ["region", "manufacturer"])
        await svc.open("supplier", supplier.id, ["city"])
        await svc.open("supplier", "00000000-0000-0000-0000-000000000001", ["city"])
        return {"item": str(item.id), "ci": str(ci.id), "col": str(col.id), "cat": str(catalog.id)}


class TestPendingEnriched:
    async def test_list_pending_catalog_item_describes_item_and_owner(self, client: AsyncClient):
        ids = await _seed()
        data = (await client.get("/api/pending")).json()
        row = next(p for p in data if p["entity_type"] == "catalog_item")
        ent = row["entity"]
        assert ent["title"] == "Zelda"
        assert ent["catalog_id"] == ids["cat"]
        assert ent["catalog_name"] == "Famicom Games"
        assert ent["sub_category_name"] == "Famicom"
        assert ent["collection_id"] == ids["col"]
        assert ent["collection_name"] == "Mi Famicom"
        assert ent["collection_item_id"] == ids["ci"]
        assert ent["current_values"] == {"region": None, "manufacturer": "Nintendo"}

    async def test_list_pending_supplier_has_name_and_type(self, client: AsyncClient):
        await _seed()
        data = (await client.get("/api/pending")).json()
        known = [p for p in data if p["entity"]["exists"] and p["entity_type"] == "supplier"]
        assert known[0]["entity"]["title"] == "Tienda Retro"
        assert known[0]["entity"]["subtitle"] == "online"

    async def test_list_pending_missing_entity_marked_not_existing(self, client: AsyncClient):
        await _seed()
        data = (await client.get("/api/pending")).json()
        assert any(not p["entity"]["exists"] for p in data)
