"""StudySpace booking transactions. Times in MongoDB are UTC."""

import os
from datetime import UTC, datetime, time, timedelta, timezone
from functools import lru_cache
from uuid import uuid4

from fastapi import HTTPException
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError

from features.auth.api import check_owner
from features.auth.api import database as shared_database

LOCAL = timezone(timedelta(hours=7))
DB_NAME = "studyspace_pa5_khoa_bookings"


@lru_cache
def database():
    if not os.getenv("KHOA_BOOKING_MONGO_URI"):
        return shared_database()
    return MongoClient(
        os.environ["KHOA_BOOKING_MONGO_URI"], tz_aware=True, serverSelectionTimeoutMS=5000
    )[DB_NAME]


def server_time():
    return datetime.now(UTC)


def room_hours(day, start, end, now):
    local = now.astimezone(LOCAL)
    monday = local.date() - timedelta(days=local.weekday())
    if not (monday <= day < monday + timedelta(days=7) and 7 <= start < end <= 17):
        raise HTTPException(422, "Choose whole hours from 07:00 to 17:00 in the current week")
    first = datetime.combine(day, time(start), LOCAL)
    if first < local:
        raise HTTPException(422, "The booking interval has started")
    return [first + timedelta(hours=i) for i in range(end - start)]


def valid_roster(owner, students):
    if (
        len(students) < 4
        or owner not in students
        or len(set(students)) != len(students)
        or any(not s or s != s.strip() for s in students)
    ):
        raise HTTPException(422, "Enter four or more distinct MSSVs including the booking creator")


def require_open_room(db, room_id, session):
    room = db.rooms.find_one({"_id": room_id}, session=session)
    if not room:
        raise HTTPException(404, "Unknown room")
    if room.get("locked") or room.get("status") == "Locked":
        raise HTTPException(409, "Room locked")


def occupied_hours(db, room_ids, day, now):
    start = datetime.combine(day, time(7), LOCAL)
    return db.slots.find(
        {
            "_id.room": {"$in": room_ids},
            "_id.hour": {"$gte": start, "$lt": start + timedelta(hours=10)},
            "$or": [
                {"kind": {"$in": ["booking", "maintenance"]}},
                {"kind": "hold", "expiresAt": {"$gt": now}},
            ],
        },
        {"_id": 1, "kind": 1, "expiresAt": 1},
    ).sort("_id.hour", 1)


def busy_hours(db, room, day, now):
    if not db.rooms.find_one({"_id": room}, {"_id": 1}):
        raise HTTPException(404, "Unknown room")
    busy = []
    for row in occupied_hours(db, [room], day, now):
        hour = row["_id"]["hour"].astimezone(LOCAL).hour
        busy.append({"startHour": hour, "endHour": hour + 1, "kind": row["kind"]})
    return {"roomId": room, "day": day, "busy": busy}


def claim_hours(db, keys, values, now, session):
    update = {"$set": values}
    if "expiresAt" not in values:
        update["$unset"] = {"expiresAt": ""}
    for key in keys:
        db.slots.update_one(
            {"_id": key, "$or": [{"kind": "free"}, {"kind": "hold", "expiresAt": {"$lte": now}}]},
            update,
            upsert=True,
            session=session,
        )


def transact_claim(db, write):
    try:
        with db.client.start_session() as session:
            return session.with_transaction(write)
    except DuplicateKeyError:
        raise HTTPException(409, "Room unavailable for this interval") from None


def acquire(db, owner, room, day, start, end, clock=server_time):
    hold_id = uuid4().hex

    def write(session):
        now = clock()
        hours = room_hours(day, start, end, now)
        require_open_room(db, room, session)
        expires = now + timedelta(minutes=5)
        keys = [{"room": room, "hour": hour} for hour in hours]
        claim_hours(
            db, keys, {"kind": "hold", "sourceId": hold_id, "expiresAt": expires}, now, session
        )
        db.holds.insert_one(
            {
                "_id": hold_id,
                "owner": owner,
                "slots": keys,
                "expiresAt": expires,
                "state": "active",
            },
            session=session,
        )
        return {"holdId": hold_id, "expiresAt": expires}

    return transact_claim(db, write)


def confirm(db, owner, hold_id, students, clock=server_time):
    valid_roster(owner, students)
    booking_id = uuid4().hex

    def write(session):
        now = clock()
        hold = db.holds.find_one({"_id": hold_id, "owner": owner}, session=session)
        if not hold:
            raise HTTPException(404, "Hold not found")
        if hold["state"] != "active" or now >= hold["expiresAt"]:
            raise HTTPException(409, "Hold expired or already consumed")
        slots = hold["slots"]
        require_open_room(db, slots[0]["room"], session)
        if slots[0]["hour"] < now:
            raise HTTPException(409, "The booking interval has started")
        result = db.slots.update_many(
            {"_id": {"$in": slots}, "kind": "hold", "sourceId": hold_id},
            {"$set": {"kind": "booking", "sourceId": booking_id}, "$unset": {"expiresAt": ""}},
            session=session,
        )
        if result.matched_count != len(slots):
            raise HTTPException(409, "Hold no longer owns every hour")
        db.bookings.insert_one(
            {
                "_id": booking_id,
                "owner": owner,
                "participantIds": students,
                "slots": slots,
                "status": "confirmed",
            },
            session=session,
        )
        db.holds.update_one({"_id": hold_id}, {"$set": {"state": "consumed"}}, session=session)
        return {"bookingId": booking_id, "status": "confirmed"}

    with db.client.start_session() as session:
        return session.with_transaction(write)


def booking_view(record):
    slots = record["slots"]
    first = slots[0]["hour"].astimezone(LOCAL)
    return {
        "bookingId": record["_id"],
        "roomId": slots[0]["room"],
        "day": first.date(),
        "startHour": first.hour,
        "endHour": first.hour + len(slots),
        "participantIds": record["participantIds"],
        "ownerId": record["owner"],
        "status": record["status"],
    }


def editable_booking(db, actor, booking_id, now, session):
    record = db.bookings.find_one({"_id": booking_id}, session=session)
    if not record:
        raise HTTPException(404, "Unknown booking")
    check_owner(actor, record["owner"])
    if record["status"] != "confirmed" or record["slots"][0]["hour"] <= now:
        raise HTTPException(409, "Only upcoming confirmed bookings may change")
    return record


def release_hours(db, booking, session):
    result = db.slots.delete_many(
        {"_id": {"$in": booking["slots"]}, "kind": "booking", "sourceId": booking["_id"]},
        session=session,
    )
    if result.deleted_count != len(booking["slots"]):
        raise HTTPException(409, "Booking no longer owns every hour")


def edit_booking(db, actor, booking_id, changes, clock):
    def write(session):
        now = clock()
        old = editable_booking(db, actor, booking_id, now, session)
        updated = {**booking_view(old), **changes}
        valid_roster(old["owner"], updated["participantIds"])
        hours = room_hours(updated["day"], updated["startHour"], updated["endHour"], now)
        keys = [{"room": updated["roomId"], "hour": hour} for hour in hours]
        if keys != old["slots"]:
            require_open_room(db, updated["roomId"], session)
            release_hours(db, old, session)
            claim_hours(db, keys, {"kind": "booking", "sourceId": booking_id}, now, session)
        db.bookings.update_one(
            {"_id": booking_id},
            {"$set": {"participantIds": updated["participantIds"], "slots": keys}},
            session=session,
        )
        return updated

    return transact_claim(db, write)


def cancel_booking(db, actor, booking_id, clock):
    def write(session):
        now = clock()
        booking = editable_booking(db, actor, booking_id, now, session)
        release_hours(db, booking, session)
        db.bookings.update_one(
            {"_id": booking_id},
            {"$set": {"status": "cancelled", "cancelledAt": now}},
            session=session,
        )
        start = booking["slots"][0]["hour"]
        if actor.role == "student" and start - now < timedelta(hours=24):
            db.booking_notices.insert_one(
                {
                    "_id": booking_id,
                    "kind": "lateCancellation",
                    "roomId": booking["slots"][0]["room"],
                    "start": start,
                    "end": booking["slots"][-1]["hour"] + timedelta(hours=1),
                    "createdAt": now,
                },
                session=session,
            )
        return {"bookingId": booking_id, "status": "cancelled"}

    with db.client.start_session() as session:
        return session.with_transaction(write)


def my_bookings(db, owner, now):
    current, history = [], []
    for record in db.bookings.find({"owner": owner}).sort("slots.0.hour", 1):
        item = booking_view(record)
        start = record["slots"][0]["hour"]
        end = record["slots"][-1]["hour"] + timedelta(hours=1)
        item["editable"] = record["status"] == "confirmed" and start > now
        item["lateCancellation"] = item["editable"] and start - now < timedelta(hours=24)
        if record["status"] == "confirmed" and end > now:
            current.append(item)
        else:
            history.append(item)
    return {"current": current, "history": history[::-1]}
