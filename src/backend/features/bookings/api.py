"""StudySpace bookings. Authentication and roles come from UC-05."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, StrictInt

from features.auth.api import current_user, student_id
from .service import acquire, busy_hours, confirm, database, edit_booking, server_time

router = APIRouter(prefix="/api/v1/bookings", tags=["bookings"])


def booking_clock():
    return server_time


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
def hold(body: Interval, owner=Depends(student_id), db=Depends(database), clock=Depends(booking_clock)):
    return acquire(db, owner, body.roomId, body.day, body.startHour, body.endHour, clock)


@router.post("/confirm", status_code=201)
def book(body: Confirmation, owner=Depends(student_id), db=Depends(database), clock=Depends(booking_clock)):
    return confirm(db, owner, body.holdId, body.participantIds, clock)

@router.get("/availability")
def availability(roomId: str, day: date, response: Response, db=Depends(database),
                 clock=Depends(booking_clock)):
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
def edit(booking_id: str, body: BookingChanges, actor=Depends(current_user),
         db=Depends(database), clock=Depends(booking_clock)):
    changes = body.model_dump(exclude_unset=True)
    if not changes or None in changes.values():
        raise HTTPException(422, "Supply at least one non-null change")
    return edit_booking(db, actor, booking_id, changes, clock)
