import os
import sys
from pathlib import Path

import pytest

os.environ["DEMO"] = "false"
os.environ["DEMO_AUTOPILOT"] = "false"
os.environ["JOIN_LIMIT_PER_MIN"] = "1000"
os.environ["CREATE_LIMIT_PER_HOUR"] = "1000"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture(autouse=True)
def fresh_db(tmp_path, monkeypatch):
    from app import config, db
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "test.db"))
    db.reset_connection()
    db.init()
    yield
    db.reset_connection()


@pytest.fixture
def clinic():
    from app import queue
    place, key = queue.create_place("Test Clinic", "clinic", ["General doctor", "Pharmacy"], 2)
    return place, key
