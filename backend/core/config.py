"""Application configuration using pydantic-settings."""

from __future__ import annotations

from functools import cached_property

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Air-gapped switch: when true, every feature that needs the internet
    # (rate providers, remote catalog library, image mirror, price lookups) is blocked.
    OFFLINE_MODE: bool = False
    # IANA zone that defines "a day" for the daily price entry of each price watch.
    PRICE_TIMEZONE: str = "America/Argentina/Buenos_Aires"
    DATABASE_URL: str = "postgresql+asyncpg://hoard:changeme@db:5432/hoard"
    SECRET_KEY: str = "change-this"
    CORS_ORIGINS: str = "http://localhost,http://localhost:3000"
    UPLOAD_DIR: str = "/app/uploads"
    BACKUP_DIR: str = "/app/backups"
    # Directory holding the official catalog library (manifest.json + files).
    # Defaults to the repo's `catalogs/` dir mounted into the image.
    CATALOG_LIBRARY_DIR: str = "/app/catalogs"
    # Optional remote source: base URL that hosts manifest.json + catalog files
    # (e.g. a repo's raw.githubusercontent.com/<owner>/<repo>/<ref>/catalogs).
    # When set, the library is fetched over HTTPS instead of the local dir.
    CATALOG_LIBRARY_URL: str = ""
    # SSRF guard: only these hosts may be fetched for the remote library.
    CATALOG_LIBRARY_ALLOWED_HOSTS: str = "raw.githubusercontent.com"
    # Offline catalog images (mirror to UPLOAD_DIR/catalog as WebP).
    IMAGE_MIRROR_AUTOSTART: bool = True
    IMAGE_MIRROR_WORKERS: int = 4
    IMAGE_MIRROR_DELAY_SECONDS: float = 0.2
    IMAGE_MIRROR_MAX_ATTEMPTS: int = 3
    # Politeness per source host (raw.githubusercontent.com rate-limits hard).
    IMAGE_MIRROR_HOST_RPS: float = 4.0
    # Rate limits / server errors are retried later by themselves, with backoff.
    IMAGE_MIRROR_RETRY_MAX: int = 8
    IMAGE_MIRROR_RETRY_BASE_SECONDS: int = 120
    # Never let the mirror leave less than this much free disk.
    IMAGE_MIRROR_MIN_FREE_GB: float = 5.0
    # Rough size of one mirrored image, used to check space before a full run.
    IMAGE_MIRROR_EST_BYTES: int = 80_000
    # Allow private/loopback source hosts (tests / lab only; SSRF guard otherwise).
    IMAGE_MIRROR_ALLOW_PRIVATE: bool = False
    # Document attachments (invoice, manual, grading certificate) per item.
    ATTACHMENT_MAX_MB: int = 20
    # Pictures the browser extension uploads to a catalog item (per file).
    EXTENSION_IMAGE_MAX_MB: int = 15
    # Base URL encoded in QR labels (e.g. http://192.168.0.9:8085). When empty the
    # URL of the incoming request is used. Labels always point to /l/<id> or /i/<id>.
    PUBLIC_BASE_URL: str = ""
    SEARCH_SIMILARITY_THRESHOLD: float = 0.3
    # First-run admin. If ADMIN_PASSWORD is empty a random one is generated and
    # written to BACKUP_DIR/initial_admin_password.txt (mode 0600).
    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: str = ""

    @cached_property
    def cors_origins_list(self) -> list[str]:
        """Parse CORS_ORIGINS into a list of origin strings."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @cached_property
    def catalog_library_allowed_hosts_list(self) -> list[str]:
        """Parse CATALOG_LIBRARY_ALLOWED_HOSTS into a list of hostnames."""
        return [
            h.strip()
            for h in self.CATALOG_LIBRARY_ALLOWED_HOSTS.split(",")
            if h.strip()
        ]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
    )


def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
