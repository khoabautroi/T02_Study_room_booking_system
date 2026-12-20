"""Coordinate room closures with the same hourly claims used by UC-03."""

import json
from datetime import date, datetime, time, timedelta
from hashlib import sha256
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt

from features.auth.api import require_admin
from features.bookings.api import Clock, Store, StudentId
from features.bookings.service import (
    LOCAL,
    booking_view,
    claim_hours,
    release_hours,
    transact_claim,
)

router = APIRouter(prefix="/api/v1", tags=["room occupancy"])


class Closure(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    roomId: str = Field(min_length=1)
    day: date
    startHour: StrictInt
    endHour: StrictInt
    reason: str = Field(min_length=1, max_length=500)
    urgent: StrictBool = False
    reviewKey: str | None = None

    def hours(self, now):
        if not 7 <= self.startHour < self.endHour <= 17:
            raise HTTPException(422, "Use whole hours from 07:00 to 17:00")
        start = datetime.combine(self.day, time(self.startHour), LOCAL)
        if start < now:
            raise HTTPException(422, "Maintenance must not start in the past")
        return [
            {"room": self.roomId, "hour": start + timedelta(hours=i)}
            for i in range(self.endHour - self.startHour)
        ]


@router.get("/admin/bookings", dependencies=[Depends(require_admin)])
def admin_bookings(roomId: str, day: date, db: Store, response: Response):
    response.headers["Cache-Control"] = "no-store"
    start = datetime.combine(day, time.min, LOCAL)
    rows = db.bookings.find(
        {
            "slots": {
                "$elemMatch": {
                    "room": roomId,
                    "hour": {"$gte": start, "$lt": start + timedelta(days=1)},
                }
            }
        }
    ).sort("slots.0.hour", 1)
    return [booking_view(row) for row in rows]


def affected_records(db, keys, now, session):
    records = {}
    for slot in db.slots.find({"_id": {"$in": keys}}, session=session):
        kind = slot["kind"]
        if kind == "free" or (kind == "hold" and slot["expiresAt"] <= now):
            continue
        if kind not in ("hold", "booking"):
            raise HTTPException(409, "A closure already covers these hours")
        source = slot["sourceId"]
        if (kind, source) not in records:
            collection = db.holds if kind == "hold" else db.bookings
            record = collection.find_one({"_id": source}, session=session)
            if not record or slot["_id"] not in record["slots"]:
                raise HTTPException(409, "Room occupancy changed, refresh the schedule")
            records[kind, source] = record
    return records


def require_review(body, records, preview=False):
    affected = [
        {
            "kind": kind,
            "id": source,
            "owner": record["owner"],
            "start": int(record["slots"][0]["hour"].timestamp() * 1000),
            "end": int((record["slots"][-1]["hour"] + timedelta(hours=1)).timestamp() * 1000),
        }
        for (kind, source), record in sorted(records.items())
    ]
    snapshot = [body.model_dump(mode="json", exclude={"reviewKey"}), affected]
    review_key = sha256(json.dumps(snapshot, sort_keys=True).encode()).hexdigest()
    if preview:
        return {"affected": affected, "reviewKey": review_key}
    if (records or body.reviewKey is not None) and body.reviewKey != review_key:
        raise HTTPException(
            409,
            {
                "message": "Review the affected bookings and holds before confirming",
                "affected": affected,
                "reviewKey": review_key,
            },
        )


def invalidate_hold(db, hold, session):
    db.slots.delete_many({"kind": "hold", "sourceId": hold["_id"]}, session=session)
    db.holds.update_one({"_id": hold["_id"]}, {"$set": {"state": "invalidated"}}, session=session)


@router.post("/admin/maintenance/review", dependencies=[Depends(require_admin)])
def review_maintenance(body: Closure, db: Store, clock: Clock):
    now = clock()
    keys = body.hours(now)
    if not db.rooms.find_one({"_id": body.roomId}):
        raise HTTPException(404, "Unknown room")
    return require_review(body, affected_records(db, keys, now, None), preview=True)


@router.post("/admin/maintenance", status_code=201, dependencies=[Depends(require_admin)])
def create_maintenance(body: Closure, db: Store, clock: Clock):
    closure_id = uuid4().hex

    def write(session):
        now = clock()
        keys = body.hours(now)
        room = db.rooms.find_one({"_id": body.roomId}, session=session)
        if not room:
            raise HTTPException(404, "Unknown room")
        db.rooms.update_one({"_id": body.roomId}, {"$inc": {"occupancyVersion": 1}}, session=session)
        records = affected_records(db, keys, now, session)
        require_review(body, records)
        owners = set()
        for (kind, source), record in records.items():
            if kind == "hold":
                invalidate_hold(db, record, session)
                continue
            release_hours(db, record, session)
            db.bookings.update_one(
                {"_id": source},
                {
                    "$set": {
                        "status": "cancelled",
                        "cancelledAt": now,
                        "maintenanceId": closure_id,
                    }
                },
                session=session,
            )
            owners.add(record["owner"])

        claim_hours(db, keys, {"kind": "maintenance", "sourceId": closure_id}, now, session)
        details = {
            "roomId": body.roomId,
            "room": room.get("number", body.roomId.removeprefix("R")),
            "floor": room["floor"],
            "start": keys[0]["hour"],
            "end": keys[-1]["hour"] + timedelta(hours=1),
            "reason": body.reason,
            "urgent": body.urgent,
            "createdAt": now,
        }
        db.maintenance.insert_one({"_id": closure_id, **details}, session=session)
        for owner in owners:
            db.maintenance_notices.insert_one(
                {"_id": closure_id + "-" + owner, "owner": owner, **details}, session=session
            )
        return {"id": closure_id, "affectedCount": len(records), "notifiedOwners": len(owners)}

    return transact_claim(db, write)


@router.get("/bookings/maintenance-notices")
def maintenance_notices(owner: StudentId, db: Store, response: Response):
    response.headers["Cache-Control"] = "no-store"
    notices = []
    for row in db.maintenance_notices.find({"owner": owner}).sort("createdAt", -1):
        row["id"] = row.pop("_id")
        for key in ("start", "end", "createdAt"):
            row[key] = int(row[key].timestamp() * 1000)
        notices.append(row)
    return notices
