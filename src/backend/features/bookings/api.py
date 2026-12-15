"""StudySpace bookings. Authentication and roles come from UC-05."""
from datetime import date

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, StrictInt

from features.auth.api import student_id
from .service import acquire, busy_hours, confirm, database, server_time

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
