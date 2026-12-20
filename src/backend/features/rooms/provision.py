"""Add the shared PA5 catalogue without resetting staging data."""

import argparse
import os

from features.auth.api import database

CATALOGUE = [
    ("101", 1, 4, ["Bảng trắng"]),
    ("102", 1, 4, ["Bảng trắng"]),
    ("104", 1, 8, ["Bảng trắng", "Màn hình"]),
    ("201", 2, 6, ["Máy chiếu", "Bảng trắng"]),
    ("202", 2, 8, ["Máy chiếu"]),
    ("203", 2, 10, ["Máy chiếu", "Bảng trắng"]),
]


def provision(db):
    """Backfill missing fields on matching IDs. Preserve staff edits and occupancy."""
    db.rooms.create_index(
        [("floor", 1), ("number", 1)],
        unique=True,
        partialFilterExpression={"number": {"$type": "string"}},
    )
    db.slots.create_index([("_id.room", 1), ("_id.hour", 1)], unique=True)
    db.bookings.create_index([("owner", 1), ("slots.0.hour", 1)])
    db.maintenance_notices.create_index([("owner", 1), ("createdAt", -1)])

    def write(session):
        for number, floor, capacity, equipment in CATALOGUE:
            room_id = "R" + number
            existing = db.rooms.find_one({"floor": floor, "number": number}, session=session)
            if existing and existing["_id"] != room_id:
                raise ValueError(f"Room {number} already has a different ID. Check the catalogue.")
            fields = {
                "floor": floor,
                "number": number,
                "capacity": capacity,
                "equipment": equipment,
                "locked": number == "203",
            }
            db.rooms.update_one(
                {"_id": room_id},
                [{"$set": {key: {"$ifNull": ["$" + key, value]} for key, value in fields.items()}}],
                upsert=True,
                session=session,
            )

    with db.client.start_session() as session:
        session.with_transaction(write)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Provision rooms and indexes for a named database")
    parser.add_argument("--database", required=True, help="Must match the configured AUTH_DB")
    args = parser.parse_args()
    if not args.database or args.database != os.getenv("AUTH_DB"):
        parser.error("Choose the same database explicitly in AUTH_DB and --database")
    if os.getenv("KHOA_BOOKING_MONGO_URI"):
        parser.error("Unset the isolated fixture URI before provisioning shared rooms")
    db = database()
    provision(db)
    print(f"Catalogue ready in {db.name}: {db.rooms.count_documents({})} rooms")
