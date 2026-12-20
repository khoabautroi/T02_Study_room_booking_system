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


def reserve(http, student, interval):
    claim = http.post("/api/v1/bookings/hold", json=interval, headers=student)
    assert claim.status_code == 201, claim.text
    result = http.post(
        "/api/v1/bookings/confirm",
        headers=student,
        json={
            "holdId": claim.json()["holdId"],
            "participantIds": STUDENTS,
        },
    )
    assert result.status_code == 201, result.text
    return result.json()["bookingId"]


ADMIN_LIST = "/api/v1/admin/bookings"
MAINTENANCE = "/api/v1/admin/maintenance"
NOTICES = "/api/v1/bookings/maintenance-notices"
CLOSURE = dict(INTERVAL, reason="Projector repair")


def test_r201_search_login_confirm_review_and_refresh(http, db):
    assert read(http)["blocks"] == []
    student = login(http, db)
    booking_id = reserve(http, student, INTERVAL)
    admin = login(http, db, "L1")
    other = login(http, db, "99000002")
    params = {"roomId": "R201", "day": DAY}
    assert http.get(ADMIN_LIST, headers=student, params=params).status_code == 403
    assert http.post(MAINTENANCE, headers=student, json=CLOSURE).status_code == 403
    bookings = http.get(ADMIN_LIST, headers=admin, params=params).json()
    assert [item["bookingId"] for item in bookings] == [booking_id]
    assert bookings[0]["participantIds"] == STUDENTS
    assert [item["kind"] for item in read(http)["blocks"]] == ["booking", "booking"]
    preview = http.post(MAINTENANCE, headers=admin, json=CLOSURE)
    assert preview.status_code == 409
    warning = preview.json()["detail"]
    review = http.post(MAINTENANCE + "/review", headers=admin, json=CLOSURE)
    assert review.status_code == 200
    assert review.json()["reviewKey"] == warning["reviewKey"]
    assert review.json()["affected"] == warning["affected"]
    assert http.post(MAINTENANCE + "/review", headers=student, json=CLOSURE).status_code == 403
    assert [row["id"] for row in warning["affected"]] == [booking_id]
    assert db.maintenance.count_documents({}) == 0
    assert db.bookings.find_one()["status"] == "confirmed"
    assert http.get(NOTICES, headers=student).json() == []
    confirmation = dict(CLOSURE, reviewKey=warning["reviewKey"])
    saved = http.post(MAINTENANCE, headers=admin, json=confirmation)
    assert saved.status_code == 201, saved.text
    assert db.bookings.find_one()["status"] == "cancelled"
    assert http.get(NOTICES, headers=other).json() == []
    notices = http.get(NOTICES, headers=student).json()
    assert len(notices) == 1
    assert notices[0]["roomId"] == "R201" and notices[0]["floor"] == 2
    assert notices[0]["start"] == int(START.timestamp() * 1000)
    assert notices[0]["end"] == int((START + timedelta(hours=2)).timestamp() * 1000)
    assert [row["kind"] for row in read(http)["blocks"]] == ["maintenance"] * 2
    assert http.post("/api/v1/bookings/hold", headers=other, json=INTERVAL).status_code == 409
    assert http.post(MAINTENANCE, headers=admin, json=confirmation).status_code == 409
    assert db.maintenance_notices.count_documents({}) == 1
    print("R201", DAY, "10:00-12:00 UTC+7", "booking", booking_id, "closure", saved.json()["id"])


def test_stale_review_does_not_cancel_new_booking(http, db):
    student = login(http, db)
    admin = login(http, db, "L1")
    hold = http.post("/api/v1/bookings/hold", headers=student, json=INTERVAL).json()
    preview = http.post(MAINTENANCE, headers=admin, json=CLOSURE).json()["detail"]
    assert preview["affected"][0]["kind"] == "hold"
    assert (
        http.post(
            "/api/v1/bookings/confirm",
            headers=student,
            json={"holdId": hold["holdId"], "participantIds": STUDENTS},
        ).status_code
        == 201
    )
    stale = http.post(
        MAINTENANCE, headers=admin, json=dict(CLOSURE, reviewKey=preview["reviewKey"])
    )
    assert stale.status_code == 409
    assert stale.json()["detail"]["affected"][0]["kind"] == "booking"
    assert db.bookings.find_one()["status"] == "confirmed"
    assert db.maintenance_notices.count_documents({}) == 0


def test_mixed_conflict_releases_whole_reservations(http, db):
    student = login(http, db)
    other = login(http, db, "99000002")
    admin = login(http, db, "L1")
    reserve(http, student, dict(INTERVAL, startHour=9, endHour=11))
    hold = http.post(
        "/api/v1/bookings/hold", headers=other, json=dict(INTERVAL, startHour=11, endHour=13)
    ).json()
    urgent = dict(CLOSURE, urgent=True)
    warning = http.post(MAINTENANCE, headers=admin, json=urgent).json()["detail"]
    assert len(warning["affected"]) == 2
    result = http.post(
        MAINTENANCE, headers=admin, json=dict(urgent, reviewKey=warning["reviewKey"])
    )
    assert result.status_code == 201, result.text
    assert result.json()["notifiedOwners"] == 1
    assert http.get(NOTICES, headers=student).json()[0]["urgent"]
    assert http.get(NOTICES, headers=other).json() == []
    assert (
        http.post(
            "/api/v1/bookings/confirm",
            headers=other,
            json={"holdId": hold["holdId"], "participantIds": STUDENTS},
        ).status_code
        == 409
    )
    assert db.slots.count_documents({}) == 2
    assert [row["kind"] for row in read(http)["blocks"]] == ["maintenance"] * 2


def test_free_room_and_expired_hold_do_not_need_review(http, db, clock):
    student = login(http, db)
    admin = login(http, db, "L1")
    assert http.post("/api/v1/bookings/hold", headers=student, json=INTERVAL).status_code == 201
    clock[0] += timedelta(minutes=5)
    result = http.post(MAINTENANCE, headers=admin, json=CLOSURE)
    assert result.status_code == 201 and result.json()["affectedCount"] == 0
    assert db.maintenance_notices.count_documents({}) == 0


def test_catalogue_permissions_release_and_occupancy(http, db):
    path = "/api/v1/admin/rooms"
    room = {"floor": 2, "number": "209", "capacity": 6, "equipment": ["Bảng trắng"]}
    student = login(http, db)
    other = login(http, db, "99000002")
    staff = login(http, db, "L1")
    assert http.post(path, json=room).status_code == 401
    assert http.post(path, json=room, headers=student).status_code == 403
    new = http.post(path, json=room, headers=staff)
    assert new.status_code == 201
    assert http.post(path, json=room, headers=staff).status_code == 409
    key = new.json()["id"]
    uri = path + "/" + key
    slot = {"roomId": key, "day": DAY, "startHour": 10, "endHour": 12}
    held = http.post("/api/v1/bookings/hold", json=slot, headers=student)
    release = "/api/v1/bookings/hold/" + held.json()["holdId"]
    assert http.delete(release, headers=other).status_code == 404
    assert http.delete(uri, headers=staff).status_code == 409
    assert http.delete(release, headers=student).status_code == 204
    assert db.slots.count_documents({"_id.room": key}) == 0
    assert http.put(uri, json={**room, "status": "Locked"}, headers=staff).status_code == 200
    assert http.post("/api/v1/bookings/hold", json=slot, headers=student).status_code == 409
    assert http.delete(uri, headers=staff).status_code == 204
