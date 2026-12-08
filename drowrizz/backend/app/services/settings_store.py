import json

from sqlalchemy.orm import Session

from ..models import AppSettings
from ..schemas import Settings


def get_settings(db: Session) -> Settings:
    row = db.get(AppSettings, 1)
    if row is None:
        return Settings()
    try:
        return Settings(**json.loads(row.data))
    except Exception:  # corrupt or outdated row: fall back to defaults
        return Settings()


def save_settings(db: Session, settings: Settings) -> Settings:
    row = db.get(AppSettings, 1)
    payload = settings.model_dump_json()
    if row is None:
        db.add(AppSettings(id=1, data=payload))
    else:
        row.data = payload
    db.commit()
    return settings


def reset_settings(db: Session) -> Settings:
    return save_settings(db, Settings())
