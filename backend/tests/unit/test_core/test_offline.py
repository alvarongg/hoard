"""OFFLINE_MODE helper and the services that honour it."""

from __future__ import annotations

import pytest

from api.services.catalog_image_service import autostart_enabled, mirror_runner
from api.services.catalog_library_service import RemoteCatalogSource
from core.config import get_settings
from core.exceptions import ToolUnavailableError
from core.offline import OfflineModeError, ensure_online, is_offline


@pytest.fixture()
def offline(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "OFFLINE_MODE", True, raising=False)
    monkeypatch.setattr("core.offline.get_settings", lambda: type("S", (), {"OFFLINE_MODE": True})())


def test_ensure_online_when_flag_off_does_nothing() -> None:
    assert is_offline() is False
    ensure_online("anything")


def test_ensure_online_when_offline_raises_with_feature_name(offline: None) -> None:
    with pytest.raises(OfflineModeError) as exc:
        ensure_online("fx-provider")
    assert exc.value.feature == "fx-provider"
    assert isinstance(exc.value, ToolUnavailableError)  # mapped to HTTP 503


def test_remote_catalog_source_when_offline_refuses_before_any_request(offline: None) -> None:
    source = RemoteCatalogSource("https://raw.githubusercontent.com/x/y", ["raw.githubusercontent.com"])
    with pytest.raises(OfflineModeError):
        source.read_manifest()


def test_image_mirror_autostart_when_offline_is_disabled(offline: None) -> None:
    assert autostart_enabled() is False


async def test_image_mirror_start_when_offline_raises(offline: None) -> None:
    with pytest.raises(OfflineModeError):
        await mirror_runner.start(session_factory=lambda: None, upload_dir="/tmp")  # type: ignore[arg-type,return-value]
