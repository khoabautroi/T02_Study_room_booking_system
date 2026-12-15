"""PA5 day 16: exercise the booking service without a running MongoDB server."""

from contextlib import nullcontext
from datetime import datetime, timedelta
from types import SimpleNamespace

import mongomock
import pytest
from fastapi import HTTPException

from features.bookings.service import LOCAL, acquire, claim_hours, confirm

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
