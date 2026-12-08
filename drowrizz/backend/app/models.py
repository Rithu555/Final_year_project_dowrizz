from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base
from .timeutil import utcnow


class DriveSession(Base):
    __tablename__ = "drive_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="camera")  # camera | demo | sample

    events: Mapped[list["Event"]] = relationship(back_populates="session", cascade="all, delete-orphan")
    samples: Mapped[list["Sample"]] = relationship(back_populates="session", cascade="all, delete-orphan")


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("drive_sessions.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    # monitoring | safe | warning | distracted | drowsy | emergency
    driver_state: Mapped[str] = mapped_column(String(20))
    # info | success | warning | danger | medical
    notification: Mapped[str] = mapped_column(String(20))
    detail: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="Recorded")
    # state | system | emergency | emergency_call
    kind: Mapped[str] = mapped_column(String(20), default="state")

    session: Mapped[DriveSession] = relationship(back_populates="events")


class Sample(Base):
    """One reading per second while monitoring. Used for analytics only."""

    __tablename__ = "samples"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("drive_sessions.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    ear: Mapped[float | None] = mapped_column(Float, nullable=True)
    drowsiness: Mapped[float] = mapped_column(Float, default=0)
    distraction: Mapped[float] = mapped_column(Float, default=0)
    state: Mapped[str] = mapped_column(String(20), default="safe")

    session: Mapped[DriveSession] = relationship(back_populates="samples")


class AppSettings(Base):
    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    data: Mapped[str] = mapped_column(Text, default="{}")
