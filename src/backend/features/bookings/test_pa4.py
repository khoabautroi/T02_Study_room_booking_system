"""PA4 TC-06–10 against the API, real JWTs and a disposable loopback replica set."""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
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
from tools.demo_accounts import accounts_for, add_missing

NOW = datetime(2026, 12, 7, 9, tzinfo=LOCAL)
START = datetime(2026, 12, 9, 10, tzinfo=LOCAL)
INTERVAL = {"roomId": "R201", "day": "2026-12-09", "startHour": 10, "endHour": 12}
A, B, C, D, E = [f"9900000{i}" for i in range(1, 6)]
GROUP = [A, B, C, D]
BASE = "/api/v1/bookings"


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
            provision(store)
            yield store
        finally:
            client.drop_database(store.name)


@pytest.fixture
def clock():
    return [NOW]


@pytest.fixture
def http(db, clock, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", uuid4().hex)
    for dep in (auth.database, database):
        monkeypatch.setitem(app.dependency_overrides, dep, lambda: db)
    monkeypatch.setitem(
        app.dependency_overrides, booking_clock, lambda: lambda: clock[0]
    )
    with TestClient(app) as client:
        yield client


def login(http, db, owner):
    email = f"{owner}@student.hcmus.edu.vn"
    account = {"role": "student", "studentId": owner, "email": email}
    if owner == "admin":
        email = "library@hcmus.edu.vn"
        account = {"role": "admin", "email": email}
    db.accounts.update_one({"email": email}, {"$setOnInsert": account}, upsert=True)
    with patch.object(auth, "send") as outbox:
        assert (
            http.post("/api/v1/auth/request-otp", json={"email": email}).status_code
            == 202
        )
        code = outbox.call_args.args[1]
    result = http.post("/api/v1/auth/verify-otp", json={"email": email, "code": code})
    assert result.status_code == 200
    return {"Authorization": "Bearer " + result.json()["accessToken"]}


def hold(http, user, interval=INTERVAL):
    result = http.post(BASE + "/hold", headers=user, json=interval)
    assert result.status_code == 201, result.text
    return result.json()["holdId"]


def confirm(http, user, claim, roster=GROUP, expected=201):
    payload = {"holdId": claim, "participantIds": roster}
    result = http.post(BASE + "/confirm", headers=user, json=payload)
    assert result.status_code == expected, result.text
    if expected == 201:
        return result.json()["bookingId"]


def slot(hour):
    return {"room": "R201", "hour": START.replace(hour=hour)}


@pytest.mark.parametrize(
    "roster,expected",
    [([A, B, C], 422), (GROUP, 201), ([A, B, C, C, D], 422), ([B, C, D, E], 422)],
    ids=["three", "valid", "duplicate", "missing-owner"],
)
def test_tc06_roster(http, db, roster, expected):
    a = login(http, db, A)
    claim = hold(http, a)
    booking = confirm(http, a, claim, roster, expected)
    assert db.bookings.count_documents({}) == int(expected == 201)
    if booking:
        doc = db.bookings.find_one({"_id": booking})
        assert doc["owner"] == A and doc["participantIds"] == GROUP
        assert db.holds.find_one({"_id": claim})["state"] == "consumed"
    assert db.slots.count_documents({"sourceId": booking or claim}) == 2


@pytest.mark.parametrize("case", ["04:59", "05:00", "wrong-owner", "replay"])
def test_tc07_expiry_and_ownership(http, db, clock, case):
    a, b = login(http, db, A), login(http, db, B)
    assert http.get("/api/v1/rooms/R201?day=2026-12-09").json()["blocks"] == []
    claim = hold(http, a)
    row = db.holds.find_one({"_id": claim})
    assert row["owner"] == A and row["expiresAt"] == NOW + timedelta(minutes=5)
    assert row["slots"] == [slot(10), slot(11)]
    clock[0] += timedelta(seconds={"04:59": 299, "05:00": 300}.get(case, 60))
    if case == "05:00":
        confirm(http, a, claim, expected=409)
        assert db.holds.find_one({"_id": claim})
        replacement = hold(http, b)
        assert db.holds.find_one({"_id": replacement})["owner"] == B
        assert db.slots.count_documents({"sourceId": replacement}) == 2
    elif case == "wrong-owner":
        confirm(http, b, claim, expected=404)
        assert db.holds.find_one({"_id": claim})["state"] == "active"
        assert db.slots.count_documents({"sourceId": claim}) == 2
    else:
        booking = confirm(http, a, claim)
        if case == "replay":
            confirm(http, a, claim, expected=409)
        assert db.slots.count_documents({"sourceId": booking}) == 2
    assert db.bookings.count_documents({}) == int(case in ("04:59", "replay"))


@pytest.mark.parametrize("start", [10, 7, 8, 9, 11, 12, 13, 14, 15])
def test_tc08_race(http, db, start):
    interval = dict(INTERVAL, startHour=start, endHour=start + 2)
    users = [login(http, db, owner) for owner in (A, B)]
    barrier = Barrier(2, timeout=10)

    def compete(user):
        barrier.wait()
        return http.post(BASE + "/hold", headers=user, json=interval)

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(compete, users))
    assert sorted(r.status_code for r in responses) == [201, 409]
    winner = next(i for i, r in enumerate(responses) if r.status_code == 201)
    claim = responses[winner].json()["holdId"]
    roster = [GROUP, [B, C, D, E]][winner]
    booking = confirm(http, users[winner], claim, roster)
    assert db.bookings.count_documents({}) == db.holds.count_documents({}) == 1
    doc = db.bookings.find_one()
    assert doc["owner"] == roster[0]
    assert doc["slots"] == [slot(start), slot(start + 1)]
    assert db.slots.count_documents({"sourceId": booking, "kind": "booking"}) == 2


@pytest.mark.parametrize("blocker", ["booking", "hold", "maintenance"])
def test_tc08_second_hour_conflict(http, db, blocker):
    a = login(http, db, A)
    row = {"_id": slot(11), "kind": blocker, "sourceId": "other"}
    if blocker == "hold":
        row["expiresAt"] = NOW + timedelta(minutes=5)
    db.slots.insert_one(row)
    assert http.post(BASE + "/hold", headers=a, json=INTERVAL).status_code == 409
    assert list(db.slots.find()) == [row]
    assert db.holds.count_documents({}) == 0


def test_tc08_mismatched_ownership_rolls_back(http, db):
    a = login(http, db, A)
    claim = hold(http, a)
    db.slots.update_one(
        {"_id": slot(11)}, {"$set": {"kind": "booking", "sourceId": "other"}}
    )
    before = list(db.slots.find().sort("_id.hour"))
    confirm(http, a, claim, expected=409)
    assert list(db.slots.find().sort("_id.hour")) == before
    assert db.bookings.count_documents({}) == 0


def test_tc09_history_and_edit_persist(http, db, clock):
    a, b = login(http, db, A), login(http, db, B)
    clock[0] = NOW - timedelta(days=1)
    past = dict(INTERVAL, day="2026-12-06", endHour=11)
    old = confirm(http, a, hold(http, a, past))
    clock[0] = NOW
    current = confirm(http, a, hold(http, a))
    other = confirm(http, b, hold(http, b, dict(INTERVAL, roomId="R202")), [B, C, D, E])
    unchanged = {"_id": {"$in": [old, other]}}
    before = list(db.bookings.find(unchanged).sort("_id"))
    mine = http.get(BASE + "/mine", headers=a).json()
    assert [r["bookingId"] for r in mine["current"]] == [current]
    assert [r["bookingId"] for r in mine["history"]] == [old]
    changes = {"participantIds": [A, B, C, E]}
    assert http.patch(f"{BASE}/{current}", headers=a, json=changes).status_code == 200
    refreshed = http.get(BASE + "/mine", headers=a).json()
    assert refreshed["current"] == [dict(mine["current"][0], **changes)]
    assert refreshed["history"] == mine["history"]
    assert list(db.bookings.find(unchanged).sort("_id")) == before
    assert db.slots.count_documents({"sourceId": current}) == 2


@pytest.mark.parametrize("seconds", [0, 1], ids=["24h", "23h59m59s"])
def test_tc10_release_and_admin_notice(http, db, clock, seconds):
    a, b, admin = [login(http, db, owner) for owner in (A, B, "admin")]
    booking = confirm(http, a, hold(http, a))
    clock[0] = START - timedelta(days=1) + timedelta(seconds=seconds)
    assert http.delete(f"{BASE}/{booking}", headers=a).status_code == 200
    assert db.bookings.find_one({"_id": booking})["status"] == "cancelled"
    assert db.slots.count_documents({"sourceId": booking}) == 0
    assert (
        http.get(BASE + "/availability?roomId=R201&day=2026-12-09").json()["busy"] == []
    )
    assert db.slots.count_documents({"sourceId": hold(http, b)}) == 2
    notices = http.get(BASE + "/notices", headers=admin).json()
    assert [(n["bookingId"], n["kind"]) for n in notices] == (
        [(booking, "lateCancellation")] if seconds else []
    )


def test_100_non_conflicting_reservations(http, db):
    """NFR-04/05. Two groups, each in one room, ten hours per day for five days."""
    groups = [("R201", GROUP), ("R202", [E, "99000006", "99000007", "99000008"])]
    expected = {}
    failures = []
    for room, roster in groups:
        student = login(http, db, roster[0])
        for offset in range(1, 6):
            day = NOW.date() + timedelta(days=offset)
            for hour in range(7, 17):
                interval = dict(
                    roomId=room, day=day.isoformat(), startHour=hour, endHour=hour + 1
                )
                claim = http.post(BASE + "/hold", headers=student, json=interval)
                if claim.status_code != 201:
                    failures.append((interval, "hold", claim.status_code))
                    continue
                payload = {"holdId": claim.json()["holdId"], "participantIds": roster}
                result = http.post(BASE + "/confirm", headers=student, json=payload)
                if result.status_code != 201:
                    failures.append((interval, "confirm", result.status_code))
                    continue
                start = datetime.combine(day, START.time(), LOCAL).replace(hour=hour)
                expected[result.json()["bookingId"]] = (room, start, roster[0])

    records = list(db.bookings.find({"status": "confirmed"}))
    slots = list(db.slots.find({"kind": "booking"}))
    print(
        f"NFR-04/05: {len(expected)}/100 confirmed, {len(records)} bookings, {len(slots)} slots"
    )
    assert len(records) == len(slots) == len(expected) == 100 - len(failures)
    assert len({(s["_id"]["room"], s["_id"]["hour"]) for s in slots}) == len(slots)
    linked = {s["sourceId"]: s["_id"] for s in slots}
    for record in records:
        key = linked[record["_id"]]
        assert record["slots"] == [key]
        assert (key["room"], key["hour"], record["owner"]) == expected[record["_id"]]
    assert not failures, failures


@pytest.mark.parametrize("changes", [{}, {"participantIds": None}])
def test_tc09_invalid_patch_preserves_booking(http, db, changes):
    a = login(http, db, A)
    booking = confirm(http, a, hold(http, a))
    before = db.bookings.find_one({"_id": booking})
    assert http.patch(f"{BASE}/{booking}", headers=a, json=changes).status_code == 422
    assert db.bookings.find_one({"_id": booking}) == before


def test_demo_inboxes_login_and_repeat_without_role_changes(http, db):
    records = accounts_for(A + "@student.hcmus.edu.vn", A, "Library@hcmus.edu.vn")
    assert add_missing(db, records) == 2
    assert add_missing(db, records) == 0
    for owner, role in ((A, "student"), ("admin", "admin")):
        headers = login(http, db, owner)
        response = http.get("/api/v1/auth/me", headers=headers)
        assert response.status_code == 200 and response.json()["role"] == role
        if owner == A:
            assert response.json()["id"] == A


def test_demo_conflict_cannot_promote_student_or_partially_insert(db):
    existing = {"email": "library@hcmus.edu.vn", "role": "student", "studentId": B}
    db.accounts.insert_one(existing)
    records = accounts_for(A + "@student.hcmus.edu.vn", A, existing["email"])
    with pytest.raises(ValueError, match="conflicts"):
        add_missing(db, records)
    assert list(db.accounts.find()) == [existing]
    records = accounts_for(A + "@student.hcmus.edu.vn", B, "other@hcmus.edu.vn")
    with pytest.raises(ValueError, match="already assigned"):
        add_missing(db, records)
    assert list(db.accounts.find()) == [existing]
