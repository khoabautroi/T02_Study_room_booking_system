"""Booking API enabled only in Khoa's isolated environment."""
from datetime import date
from hashlib import sha256
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, StrictInt

from .service import acquire, confirm, database, server_time

router = APIRouter(prefix="/api/v1/bookings")
bearer = HTTPBearer(auto_error=False)


def student(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
            db=Depends(database)):
    if credentials:
        digest = sha256(credentials.credentials.encode()).hexdigest()
        account = db.accounts.find_one({"tokenHash": digest})
        if account:
            return account["_id"]
    raise HTTPException(401, "A valid test student session is required")


def booking_clock():
    return server_time


class Interval(BaseModel):
    roomId: str
    day: date
    startHour: StrictInt
    endHour: StrictInt


class Confirmation(BaseModel):
    holdId: str
    participantIds: list[str]


@router.post("/hold", status_code=201)
def hold(body: Interval, owner=Depends(student), db=Depends(database), clock=Depends(booking_clock)):
    return acquire(db, owner, body.roomId, body.day, body.startHour, body.endHour, clock)


@router.post("/confirm", status_code=201)
def book(body: Confirmation, owner=Depends(student), db=Depends(database), clock=Depends(booking_clock)):
    return confirm(db, owner, body.holdId, body.participantIds, clock)
