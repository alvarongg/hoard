"""Dashboard state: alerts the user dismissed.

Alerts themselves are derived from observations on every request; only the
dismissal is stored, keyed by a stable string that changes when the underlying
event changes (a new observation raises the alert again).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import Base


class DismissedAlert(Base):
    __tablename__ = "dismissed_alerts"

    alert_key: Mapped[str] = mapped_column(String(200), primary_key=True)
    dismissed_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    def __repr__(self) -> str:
        return f"<DismissedAlert({self.alert_key!r})>"
