"""PA5 shared database checks on disposable loopback replica sets."""

import os
from datetime import datetime
from uuid import uuid4

import pytest
from pymongo import MongoClient

from features.bookings.service import LOCAL
from features.rooms.provision import provision

NOW = datetime(2026, 12, 18, 9, tzinfo=LOCAL)
DAY = "2026-12-19"
START = datetime(2026, 12, 19, 10, tzinfo=LOCAL)


@pytest.fixture
def db():
    port = os.getenv("KHOA_LOCAL_TEST_PORT")
    if not port:
        pytest.skip("Set KHOA_LOCAL_TEST_PORT for replica-set tests")
    with MongoClient("127.0.0.1", int(port), tz_aware=True, serverSelectionTimeoutMS=5000) as client:
        store = client["khoa_booking_test_" + uuid4().hex]
        try:
            yield store
        finally:
            client.drop_database(store.name)


def test_provision_preserves_rooms_accounts_and_busy_hours(db):
    db.rooms.insert_one({"_id": "R201", "floor": 2, "capacity": 12, "locked": True})
    db.accounts.insert_one({"_id": "staff", "role": "admin"})
    slot = {"_id": {"room": "R201", "hour": START}, "kind": "booking", "sourceId": "BK1"}
    db.slots.insert_one(slot)
    provision(db)
    provision(db)
    assert db.rooms.count_documents({}) == 6
    room = db.rooms.find_one({"_id": "R201"})
    assert room["capacity"] == 12 and room["locked"] and room["number"] == "201"
    assert db.slots.find_one() == slot
    assert db.accounts.find_one() == {"_id": "staff", "role": "admin"}


def test_provision_rolls_back_catalogue_if_room_has_different_id(db):
    db.rooms.insert_one({"_id": "existing", "floor": 2, "number": "201"})
    with pytest.raises(ValueError, match="different ID"):
        provision(db)
    assert db.rooms.count_documents({}) == 1
