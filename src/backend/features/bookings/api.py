"""StudySpace bookings. Authentication and roles come from UC-05."""

from collections.abc import Callable
from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, StrictInt
from pymongo.database import Database

from features.auth.api import User, current_user, require_admin, student_id

from .service import (
    acquire,
    busy_hours,
    cancel_booking,
    confirm,
    database,
    edit_booking,
    my_bookings,
    server_time,
)

router = APIRouter(prefix="/api/v1/bookings", tags=["bookings"])


def booking_clock():
    return server_time


StudentId = Annotated[str, Depends(student_id)]
Actor = Annotated[User, Depends(current_user)]
Store = Annotated[Database, Depends(database)]
Clock = Annotated[Callable[[], datetime], Depends(booking_clock)]


class Interval(BaseModel):
    model_config = ConfigDict(extra="forbid")
    roomId: str
    day: date
    startHour: StrictInt
    endHour: StrictInt


class Confirmation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    holdId: str
    participantIds: list[str]


@router.post("/hold", status_code=201)
def hold(body: Interval, owner: StudentId, db: Store, clock: Clock):
    return acquire(db, owner, body.roomId, body.day, body.startHour, body.endHour, clock)


@router.post("/confirm", status_code=201)
def book(
    body: Confirmation,
    owner: StudentId,
    db: Store,
    clock: Clock,
):
    return confirm(db, owner, body.holdId, body.participantIds, clock)


@router.get("/availability")
def availability(roomId: str, day: date, response: Response, db: Store, clock: Clock):
    response.headers["Cache-Control"] = "no-store"
    return busy_hours(db, roomId, day, clock())


class BookingChanges(BaseModel):
    model_config = ConfigDict(extra="forbid")
    roomId: str | None = None
    day: date | None = None
    startHour: StrictInt | None = None
    endHour: StrictInt | None = None
    participantIds: list[str] | None = None


@router.patch("/{booking_id}")
def edit(
    booking_id: str,
    body: BookingChanges,
    actor: Actor,
    db: Store,
    clock: Clock,
):
    changes = body.model_dump(exclude_unset=True)
    if not changes or None in changes.values():
        raise HTTPException(422, "Supply at least one non-null change")
    return edit_booking(db, actor, booking_id, changes, clock)


@router.delete("/{booking_id}")
def cancel(booking_id: str, actor: Actor, db: Store, clock: Clock):
    return cancel_booking(db, actor, booking_id, clock)


@router.get("/notices", dependencies=[Depends(require_admin)])
def notices(db: Store):
    rows = db.booking_notices.find().sort("createdAt", -1)
    return [{"bookingId": row.pop("_id"), **row} for row in rows]


@router.get("/mine")
def mine(
    response: Response,
    viewer: StudentId,
    db: Store,
    clock: Clock,
):
    response.headers["Cache-Control"] = "no-store"
    return my_bookings(db, viewer, clock())


@router.delete("/hold/{hold_id}", status_code=204)
def release_hold(hold_id: str, owner: StudentId, db: Store):
    from .service import transact_claim

    def write(session):
        result = db.holds.update_one(
            {"_id": hold_id, "owner": owner, "state": "active"},
            {"$set": {"state": "released"}}, session=session)
        if not result.matched_count:
            raise HTTPException(404, "No active hold for this user")
        db.slots.delete_many({"kind": "hold", "sourceId": hold_id}, session=session)

    transact_claim(db, write)
    return Response(status_code=204)
