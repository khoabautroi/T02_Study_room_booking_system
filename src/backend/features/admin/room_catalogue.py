"""Day-12 room catalogue fixture. No Atlas writes or real authentication yet."""
from threading import RLock
from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator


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


class Room(RoomInput):
    room_id: str


class Catalogue:
    def __init__(self):
        self.lock = RLock()
        self.rooms = {"R201": Room(room_id="R201", floor=2, number="201", capacity=6,
                                    equipment=["Whiteboard", "Projector"])}
        # Fixture-only seam: later replace with Khoa's authoritative occupancy query.
        self.occupied: set[str] = set()

    def get(self, room_id):
        if room_id not in self.rooms:
            raise HTTPException(404, "Room not found")
        return self.rooms[room_id]

    def unique(self, data, except_id=None):
        if any(r.floor == data.floor and r.number == data.number and r.room_id != except_id
               for r in self.rooms.values()):
            raise HTTPException(409, "Floor and room number already exist")

    def create(self, data):
        with self.lock:
            self.unique(data)
            room_id = f"R{data.number}"
            if room_id in self.rooms:
                room_id = f"F{data.floor}-R{data.number}"
                if room_id in self.rooms:
                    raise HTTPException(409, "Room ID collision")
            room = Room(room_id=room_id, **data.model_dump())
            self.rooms[room_id] = room
            return room

    def update(self, room_id, data):
        with self.lock:
            old = self.get(room_id)
            self.unique(data, room_id)
            if room_id in self.occupied and (data.status == "Locked" or
                    (old.floor, old.number) != (data.floor, data.number)):
                raise HTTPException(409, "Room has active occupancy")
            room = Room(room_id=room_id, **data.model_dump())
            self.rooms[room_id] = room
            return room

    def delete(self, room_id):
        with self.lock:
            self.get(room_id)
            if room_id in self.occupied:
                raise HTTPException(409, "Room has active occupancy")
            del self.rooms[room_id]


def make_router(store: Catalogue) -> APIRouter:
    router = APIRouter(prefix="/api/v1/admin/rooms", tags=["admin fixture"])

    @router.get("", response_model=list[Room])
    def list_rooms():
        with store.lock:
            return list(store.rooms.values())

    @router.get("/{room_id}", response_model=Room)
    def get_room(room_id: str):
        with store.lock:
            return store.get(room_id)

    @router.post("", response_model=Room, status_code=201)
    def create_room(data: RoomInput):
        return store.create(data)

    @router.put("/{room_id}", response_model=Room)
    def update_room(room_id: str, data: RoomInput):
        return store.update(room_id, data)

    @router.delete("/{room_id}", status_code=204)
    def delete_room(room_id: str):
        store.delete(room_id)
        return Response(status_code=204)

    return router
