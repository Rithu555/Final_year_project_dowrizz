import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ["DROWRIZZ_DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["DROWRIZZ_SEED_DEMO_DATA"] = "true"
os.environ["DROWRIZZ_STATIC_DIR"] = f"{_tmp}/none"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c
