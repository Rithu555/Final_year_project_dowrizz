from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, model_validator

from .timeutil import iso

UTCDateTime = Annotated[datetime, PlainSerializer(lambda d: iso(d), return_type=str, when_used="json")]

DriverState = Literal["monitoring", "safe", "warning", "distracted", "drowsy", "emergency"]
Notification = Literal["info", "success", "warning", "danger", "medical"]


class NotificationPrefs(BaseModel):
    info: bool = True
    success: bool = True
    warning: bool = True
    danger: bool = True
    medical: bool = True


class Settings(BaseModel):
    ear_threshold: float = Field(0.25, ge=0.10, le=0.40)
    mar_threshold: float = Field(0.45, ge=0.20, le=0.90)
    warning_delay: float = Field(2, ge=0.5, le=30)
    danger_delay: float = Field(4, ge=1, le=60)
    camera_source: str = "default"
    camera_enabled: bool = True
    record_video: bool = False  # stored for the UI; the server never saves video
    demo_mode: bool = False
    response_timeout: int = Field(8, ge=3, le=60)
    emergency_number: str = Field("112", min_length=2, max_length=15, pattern=r"^[0-9+ ]+$")
    notifications: NotificationPrefs = NotificationPrefs()

    @model_validator(mode="after")
    def _danger_after_warning(self):
        if self.danger_delay <= self.warning_delay:
            raise ValueError("Danger delay must be longer than warning delay.")
        return self


class SessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    started_at: UTCDateTime
    ended_at: UTCDateTime | None = None
    source: str


class SessionStart(BaseModel):
    source: Literal["camera", "demo"] = "camera"


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    session_id: int
    ts: UTCDateTime
    driver_state: str
    notification: str
    detail: str
    status: str
    kind: str


class EventCreate(BaseModel):
    driver_state: DriverState = "monitoring"
    notification: Notification = "info"
    detail: str = Field(min_length=1, max_length=300)


class EventSummary(BaseModel):
    events_recorded: int
    driver_alerts: int
    emergency_calls: int
    range_start: UTCDateTime | None
    range_end: UTCDateTime | None


class EventPage(BaseModel):
    items: list[EventOut]
    total: int
    page: int
    page_size: int
    summary: EventSummary


class LocationIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    heading: float | None = None


class TriggerIn(BaseModel):
    reason: str = "Manual simulation from the Emergency page."
