"""Acquire without a collection item, and reopening an acquired search."""

# ruff: noqa: F401, F811
from __future__ import annotations

from httpx import AsyncClient

from api.models.wishlist import WishlistItem
from tests.integration.test_routes.test_wishlist import (  # noqa: F401  (fixtures)
    _setup_db,
    client,
    db_session,
    sample_catalog_item,
    sample_collection,
    sample_wishlist_item,
)


class TestAcquireWithoutCollectionItem:
    async def test_acquire_without_collection_item_marks_acquired_unlinked(
        self, client: AsyncClient, sample_wishlist_item: WishlistItem
    ) -> None:
        response = await client.post(f"/api/wishlist/{sample_wishlist_item.id}/acquire", json={})
        assert response.status_code == 200
        body = response.json()
        assert body["is_acquired"] is True
        assert body["acquired_collection_item_id"] is None
        assert body["acquired_date"] is not None

    async def test_acquire_with_unknown_collection_item_returns_404(
        self, client: AsyncClient, sample_wishlist_item: WishlistItem
    ) -> None:
        payload = {"acquired_collection_item_id": "00000000-0000-0000-0000-000000000000"}
        response = await client.post(
            f"/api/wishlist/{sample_wishlist_item.id}/acquire", json=payload
        )
        assert response.status_code == 404


class TestReopen:
    async def test_reopen_acquired_item_clears_acquisition_and_reactivates(
        self, client: AsyncClient, sample_wishlist_item: WishlistItem
    ) -> None:
        await client.post(f"/api/wishlist/{sample_wishlist_item.id}/acquire", json={})
        response = await client.post(f"/api/wishlist/{sample_wishlist_item.id}/reopen")
        assert response.status_code == 200
        body = response.json()
        assert body["is_acquired"] is False
        assert body["acquired_date"] is None
        assert body["acquired_collection_item_id"] is None
        assert body["is_active"] is True

    async def test_reopen_item_that_is_not_acquired_returns_422(
        self, client: AsyncClient, sample_wishlist_item: WishlistItem
    ) -> None:
        response = await client.post(f"/api/wishlist/{sample_wishlist_item.id}/reopen")
        assert response.status_code == 422

    async def test_reopen_unknown_item_returns_404(self, client: AsyncClient) -> None:
        response = await client.post(
            "/api/wishlist/00000000-0000-0000-0000-000000000000/reopen"
        )
        assert response.status_code == 404
