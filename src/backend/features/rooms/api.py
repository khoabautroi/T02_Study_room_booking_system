"""Read the same room-hours as booking and maintenance, in mobile Schedule format."""

from datetime import date, timedelta

from fastapi import APIRouter, HTTPException, Response

from features.bookings.api import Clock, Store
from features.bookings.service import occupied_hours

router = APIRouter(prefix="/api/v1/rooms", tags=["rooms"])


def schedules(db, day, now, room_id=None):
    query = {} if room_id is None else {"_id": room_id}
    rooms = db.rooms.find(query).sort([("floor", 1), ("number", 1)])
    result = {}
    for room in rooms:
        key = room["_id"]
        result[key] = {
            "room": {
                "id": key,
                "number": room.get("number", key.removeprefix("R")),
                "floor": room["floor"],
                "capacity": room.get("capacity", 0),
                "equipment": room.get("equipment", []),
                "locked": bool(room.get("locked") or room.get("status") == "Locked"),
            },
            "blocks": [],
        }
    if result:
        for slot in occupied_hours(db, list(result), day, now):
            start = slot["_id"]["hour"]
            block = {
                "kind": slot["kind"],
                "start": int(start.timestamp() * 1000),
                "end": int((start + timedelta(hours=1)).timestamp() * 1000),
            }
            if slot["kind"] == "hold":
                block["expiresAt"] = int(slot["expiresAt"].timestamp() * 1000)
            result[slot["_id"]["room"]]["blocks"].append(block)
    return list(result.values())


@router.get("")
def list_rooms(day: date, response: Response, db: Store, clock: Clock):
    response.headers["Cache-Control"] = "no-store"
    return schedules(db, day, clock())


@router.get("/{room_id}")
def room_details(room_id: str, day: date, response: Response, db: Store, clock: Clock):
    response.headers["Cache-Control"] = "no-store"
    found = schedules(db, day, clock(), room_id)
    if not found:
        raise HTTPException(404, "Unknown room")
    return found[0]
