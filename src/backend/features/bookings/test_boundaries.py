"""PA5 day 16: exercise the booking service without a running MongoDB server."""

from contextlib import nullcontext
from datetime import datetime, timedelta
from types import SimpleNamespace

import mongomock
import pytest
from fastapi import HTTPException

from features.auth.api import User
from features.bookings.service import (
    LOCAL,
    acquire,
    busy_hours,
    cancel_booking,
    claim_hours,
    confirm,
    edit_booking,
    my_bookings,
)

NOW = datetime(2026, 12, 11, 9, tzinfo=LOCAL)
DAY = (NOW + timedelta(days=1)).date()
A, B, C, D = ("99000001", "99000002", "99000003", "99000004")
GROUP = [A, B, C, D]


@pytest.fixture
def db(monkeypatch):
    client = mongomock.MongoClient(tz_aware=True)
    # Run the actual service callback once. Real rollback and races need a replica set.
    session = SimpleNamespace(with_transaction=lambda write: write(None))
    monkeypatch.setattr(client, "start_session", lambda: nullcontext(session))
    store = client.studyspace
    store.rooms.insert_one({"_id": "R201"})
    return store


def hold(db, owner=A, start=10, end=12, now=NOW):
    return acquire(db, owner, "R201", DAY, start, end, lambda: now)


@pytest.mark.parametrize("elapsed_ms", [299_000, 299_999])
def test_confirm_before_expiry(db, elapsed_ms):
    claim = hold(db)
    assert claim["expiresAt"] == NOW + timedelta(minutes=5)
    now = NOW + timedelta(milliseconds=elapsed_ms)
    result = confirm(db, A, claim["holdId"], GROUP, lambda: now)
    assert db.holds.find_one()["state"] == "consumed"
    assert (
        db.slots.count_documents(
            {"kind": "booking", "sourceId": result["bookingId"], "expiresAt": {"$exists": False}}
        )
        == 2
    )


@pytest.mark.parametrize("elapsed_ms", [300_000, 300_001])
def test_expired_hold_rejected_before_cleanup(db, elapsed_ms):
    claim = hold(db)
    now = NOW + timedelta(milliseconds=elapsed_ms)
    with pytest.raises(HTTPException) as error:
        confirm(db, A, claim["holdId"], GROUP, lambda: now)
    assert error.value.status_code == 409
    assert db.bookings.count_documents({}) == 0
    assert db.holds.count_documents({"_id": claim["holdId"]}) == 1
    replacement = hold(db, B, now=now)
    assert db.slots.count_documents({"sourceId": replacement["holdId"]}) == 2


@pytest.mark.parametrize("kind", ["hold", "booking", "maintenance"])
def test_overlapping_first_hour_is_rejected(db, kind):
    if kind == "maintenance":
        key = {"room": "R201", "hour": datetime(2026, 12, 12, 10, tzinfo=LOCAL)}
        claim_hours(db, [key], {"kind": kind, "sourceId": "maintenance-1"}, NOW, None)
    else:
        claim = hold(db)
        if kind == "booking":
            confirm(db, A, claim["holdId"], GROUP, lambda: NOW)
    original = list(db.slots.find())
    with pytest.raises(HTTPException) as error:
        hold(db, B, now=NOW + timedelta(seconds=299))
    assert error.value.status_code == 409
    assert list(db.slots.find()) == original
    assert db.holds.count_documents({"owner": B}) == 0


@pytest.mark.parametrize(("start", "end"), [(9, 10), (12, 13)])
def test_adjacent_intervals_can_both_be_confirmed(db, start, end):
    first = hold(db)
    confirm(db, A, first["holdId"], GROUP, lambda: NOW)
    second = hold(db, B, start, end)
    confirm(db, B, second["holdId"], GROUP, lambda: NOW)
    assert db.bookings.count_documents({"status": "confirmed"}) == 2
    assert db.slots.count_documents({"kind": "booking"}) == 3


@pytest.fixture
def booking_id(db):
    slots = [
        {"room": "R201", "hour": datetime(2026, 12, 12, hour, tzinfo=LOCAL)} for hour in (10, 11)
    ]
    db.bookings.insert_one(
        {"_id": "BK-A", "owner": A, "slots": slots, "participantIds": GROUP, "status": "confirmed"}
    )
    db.slots.insert_many([{"_id": key, "kind": "booking", "sourceId": "BK-A"} for key in slots])
    return "BK-A"


@pytest.mark.parametrize(
    ("seconds_before", "role", "expect_notice"),
    [
        (86401, "student", False),
        (86400, "student", False),
        (86399, "student", True),
        (1, "student", True),
        (86399, "admin", False),
    ],
)
def test_release_and_notice_at_cancellation_boundary(
    db, booking_id, seconds_before, role, expect_notice
):
    start = datetime(2026, 12, 12, 10, tzinfo=LOCAL)
    now = start - timedelta(seconds=seconds_before)
    actor = User(id=A if role == "student" else "L1", role=role)
    if role == "student":
        current = my_bookings(db, A, now)["current"]
        assert current[0]["lateCancellation"] is expect_notice
    result = cancel_booking(db, actor, booking_id, lambda: now)
    assert result["status"] == "cancelled"
    assert db.slots.count_documents({}) == 0
    assert db.bookings.find_one()["cancelledAt"] == now
    assert db.booking_notices.count_documents({}) == int(expect_notice)
    if expect_notice:
        assert db.booking_notices.find_one() == {
            "_id": booking_id,
            "kind": "lateCancellation",
            "roomId": "R201",
            "start": start,
            "end": start + timedelta(hours=2),
            "createdAt": now,
        }
    with pytest.raises(HTTPException) as error:
        cancel_booking(db, actor, booking_id, lambda: now)
    assert error.value.status_code == 409
    assert db.booking_notices.count_documents({}) == int(expect_notice)


@pytest.mark.parametrize("seconds_after_start", [0, 1])
def test_started_booking_cannot_be_cancelled(db, booking_id, seconds_after_start):
    now = datetime(2026, 12, 12, 10, tzinfo=LOCAL) + timedelta(seconds=seconds_after_start)
    with pytest.raises(HTTPException) as error:
        cancel_booking(db, User(id=A, role="student"), booking_id, lambda: now)
    assert error.value.status_code == 409
    assert db.bookings.find_one()["status"] == "confirmed"
    assert db.slots.count_documents({"sourceId": booking_id}) == 2
    assert db.booking_notices.count_documents({}) == 0


def test_public_availability_changes_at_expiry(db):
    hold(db)
    expiry = NOW + timedelta(minutes=5)
    assert busy_hours(db, "R201", DAY, expiry - timedelta(milliseconds=1))["busy"] == [
        {"startHour": 10, "endHour": 11, "kind": "hold"},
        {"startHour": 11, "endHour": 12, "kind": "hold"},
    ]
    assert busy_hours(db, "R201", DAY, expiry)["busy"] == []


def test_other_student_cannot_consume_hold(db):
    claim = hold(db)
    with pytest.raises(HTTPException) as error:
        confirm(db, B, claim["holdId"], GROUP, lambda: NOW)
    assert error.value.status_code == 404
    assert db.holds.find_one()["state"] == "active"
    assert db.bookings.count_documents({}) == 0


def test_interval_already_started_during_hold(db):
    start = datetime(2026, 12, 12, 10, tzinfo=LOCAL)
    claim = hold(db, now=start - timedelta(minutes=1))
    with pytest.raises(HTTPException) as error:
        confirm(db, A, claim["holdId"], GROUP, lambda: start + timedelta(seconds=1))
    assert error.value.status_code == 409
    assert db.bookings.count_documents({}) == 0


def test_unknown_booking_cannot_release_another_slot(db, booking_id):
    with pytest.raises(HTTPException) as error:
        cancel_booking(db, User(id=A, role="student"), "missing", lambda: NOW)
    assert error.value.status_code == 404
    assert db.slots.count_documents({"sourceId": booking_id}) == 2


def test_move_releases_only_the_vacated_hour(db, booking_id):
    owner = User(id=A, role="student")
    changes = {"startHour": 11, "endHour": 13}
    edit_booking(db, owner, booking_id, changes, lambda: NOW)
    assert [s["startHour"] for s in busy_hours(db, "R201", DAY, NOW)["busy"]] == [11, 12]
    hold(db, B, 10, 11)
    assert db.slots.count_documents({"sourceId": booking_id}) == 2


def test_invalid_room_preserves_original_booking(db, booking_id):
    with pytest.raises(HTTPException) as error:
        edit_booking(db, User(id=A, role="student"), booking_id, {"roomId": "missing"}, lambda: NOW)
    assert error.value.status_code == 404
    assert db.slots.count_documents({"sourceId": booking_id}) == 2
