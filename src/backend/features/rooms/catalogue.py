"""Authenticated version of the team's room catalogue, backed by MongoDB."""

from datetime import timedelta
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from features.auth.api import require_admin
from features.bookings.api import Clock, Store
from features.bookings.service import transact_claim

router = APIRouter(
    prefix="/api/v1/admin/rooms",
    tags=["catalogue"],
    dependencies=[Depends(require_admin)],
)


class RoomInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    floor: Literal[1, 2]
    number: str = Field(min_length=1, max_length=20, pattern=r"^[A-Za-z0-9-]+$")
    capacity: int = Field(gt=0, strict=True)
    equipment: list[str] = Field(default_factory=list)
    status: Literal["Active", "Locked"] = "Active"

    @field_validator("number", mode="before")
    @classmethod
    def normalize_number(cls, value):
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("equipment")
    @classmethod
    def normalize_equipment(cls, values):
        return list(dict.fromkeys(v.strip() for v in values if v.strip()))


def occupied(db, room_id, now, session):
    return db.slots.find_one(
        {
            "_id.room": room_id,
            "_id.hour": {"$gt": now - timedelta(hours=1)},
            "$or": [
                {"kind": {"$in": ["booking", "maintenance"]}},
                {"kind": "hold", "expiresAt": {"$gt": now}},
            ],
        },
        session=session,
    )


def save(db, data, room_id, now):
    def write(session):
        # Serialize catalogue mutations, even before optional indexes are installed.
        db.catalogue_meta.update_one(
            {"_id": "rooms"}, {"$inc": {"version": 1}}, upsert=True, session=session
        )
        if db.rooms.find_one(
            {"floor": data.floor, "number": data.number, "_id": {"$ne": room_id}},
            session=session,
        ):
            raise HTTPException(409, "Duplicate room on this floor")
        fields = {**data.model_dump(), "locked": data.status == "Locked"}
        if room_id is None:
            key = "R" + data.number
            if db.rooms.find_one({"_id": key}, session=session) or db.bookings.find_one(
                {"slots.room": key}, session=session
            ):
                key = uuid4().hex
            db.rooms.insert_one({"_id": key, **fields}, session=session)
        else:
            key = room_id
            old = db.rooms.find_one({"_id": key}, session=session)
            if not old:
                raise HTTPException(404, "Unknown room")
            if (
                fields["locked"]
                or any(fields[k] != old.get(k) for k in ("floor", "number"))
            ) and occupied(db, key, now, session):
                raise HTTPException(409, "Room has active occupancy")
            db.rooms.update_one({"_id": key}, {"$set": fields}, session=session)
        return {"id": key, **fields}

    return transact_claim(db, write)


@router.post("", status_code=201)
def create(data: RoomInput, db: Store, clock: Clock):
    return save(db, data, None, clock())


@router.put("/{room_id}")
def change(room_id: str, data: RoomInput, db: Store, clock: Clock):
    return save(db, data, room_id, clock())


@router.delete("/{room_id}", status_code=204)
def remove(room_id: str, db: Store, clock: Clock):
    def write(session):
        if occupied(db, room_id, clock(), session):
            raise HTTPException(409, "Room has active occupancy")
        if not db.rooms.delete_one({"_id": room_id}, session=session).deleted_count:
            raise HTTPException(404, "Unknown room")

    transact_claim(db, write)
    return Response(status_code=204)
