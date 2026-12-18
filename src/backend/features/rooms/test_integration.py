"""PA5 shared database checks on disposable loopback replica sets."""

import os
from datetime import datetime, timedelta
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from features.auth import api as auth
from features.bookings.api import booking_clock, database
from features.bookings.service import LOCAL
from features.rooms.provision import provision
from main import app

NOW = datetime(2026, 12, 18, 9, tzinfo=LOCAL)
DAY = "2026-12-19"
START = datetime(2026, 12, 19, 10, tzinfo=LOCAL)


@pytest.fixture
def db():
    port = os.getenv("KHOA_LOCAL_TEST_PORT")
    if not port:
        pytest.skip("Set KHOA_LOCAL_TEST_PORT for replica-set tests")
    with MongoClient(
        "127.0.0.1", int(port), tz_aware=True, serverSelectionTimeoutMS=5000
    ) as client:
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


STUDENTS = ["99000001", "99000002", "99000003", "99000004"]
INTERVAL = {"roomId": "R201", "day": DAY, "startHour": 10, "endHour": 12}


@pytest.fixture
def clock():
    return [NOW]


@pytest.fixture
def http(db, monkeypatch, clock):
    provision(db)
    monkeypatch.setenv("AUTH_SECRET", uuid4().hex)
    monkeypatch.setitem(app.dependency_overrides, auth.database, lambda: db)
    monkeypatch.setitem(app.dependency_overrides, database, lambda: db)
    monkeypatch.setitem(app.dependency_overrides, booking_clock, lambda: lambda: clock[0])
    with TestClient(app) as client:
        yield client


def login(http, db, owner="99000001"):
    admin = owner == "L1"
    email = "library@hcmus.edu.vn" if admin else owner + "@student.hcmus.edu.vn"
    db.accounts.insert_one({"_id": owner, "role": "admin" if admin else "student", "email": email})
    with patch.object(auth, "send") as outbox:
        assert http.post("/api/v1/auth/request-otp", json={"email": email}).status_code == 202
        code = outbox.call_args.args[1]
    result = http.post("/api/v1/auth/verify-otp", json={"email": email, "code": code})
    assert result.status_code == 200
    return {"Authorization": "Bearer " + result.json()["accessToken"]}


def read(http):
    result = http.get("/api/v1/rooms/R201", params={"day": DAY})
    assert result.status_code == 200
    return result.json()


def test_list_detail_hold_and_expiry(http, db, clock):
    rooms = http.get("/api/v1/rooms", params={"day": DAY}).json()
    assert len(rooms) == 6
    detail = read(http)
    assert detail in rooms
    assert detail["room"]["number"] == "201" and detail["room"]["capacity"] == 6
    assert detail["blocks"] == []
    assert http.get("/api/v1/rooms/missing", params={"day": DAY}).status_code == 404
    student = login(http, db)
    hold = http.post("/api/v1/bookings/hold", json=INTERVAL, headers=student)
    assert hold.status_code == 201
    blocks = read(http)["blocks"]
    assert blocks == [
        {
            "kind": "hold",
            "start": int((START + timedelta(hours=i)).timestamp() * 1000),
            "end": int((START + timedelta(hours=i + 1)).timestamp() * 1000),
            "expiresAt": int((NOW + timedelta(minutes=5)).timestamp() * 1000),
        }
        for i in (0, 1)
    ]
    clock[0] += timedelta(minutes=5)
    assert read(http)["blocks"] == []
    assert db.holds.count_documents({}) == 1


def test_locked_room_rejected_even_with_stale_selection(http, db):
    student = login(http, db)
    hold = http.post("/api/v1/bookings/hold", json=INTERVAL, headers=student).json()
    db.rooms.update_one({"_id": "R201"}, {"$set": {"locked": True}})
    assert read(http)["room"]["locked"]
    body = {"holdId": hold["holdId"], "participantIds": STUDENTS}
    assert http.post("/api/v1/bookings/confirm", json=body, headers=student).status_code == 409
    locked = dict(INTERVAL, roomId="R203")
    assert http.post("/api/v1/bookings/hold", json=locked, headers=student).status_code == 409
    assert db.bookings.count_documents({}) == 0
