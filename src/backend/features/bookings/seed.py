"""Reset only Khoa's dedicated booking fixtures. Stop sandbox clients first."""

import argparse
import os
from datetime import date, datetime, time

from pymongo import MongoClient

from .service import LOCAL

DB_NAME = "studyspace_pa5_khoa_bookings"


def reset(db, day):
    if db.name != DB_NAME and not db.name.startswith("khoa_booking_test_"):
        raise ValueError("Reset is restricted to the isolated booking database")
    collections = (
        "rooms",
        "slots",
        "accounts",
        "auth_codes",
        "holds",
        "bookings",
        "booking_notices",
    )
    # Create collections outside a transaction for replica sets and Atlas.
    for name in collections:
        if name not in db.list_collection_names():
            db.create_collection(name)
    students = [f"9900000{i}" for i in range(1, 6)]

    def write(session):
        for name in collections:
            db[name].delete_many({}, session=session)
        db.rooms.insert_one({"_id": "R201", "floor": 2}, session=session)
        db.slots.insert_many(
            [
                {
                    "_id": {"room": "R201", "hour": datetime.combine(day, time(hour), LOCAL)},
                    "kind": "free",
                }
                for hour in (10, 11)
            ],
            session=session,
        )
        db.accounts.insert_many(
            [
                {
                    "_id": sid,
                    "studentId": sid,
                    "role": "student",
                    "email": f"{sid}@student.hcmus.edu.vn",
                }
                for sid in students
            ],
            session=session,
        )
        db.accounts.insert_one(
            {"_id": "L1", "role": "admin", "email": "library@hcmus.edu.vn"}, session=session
        )

    with db.client.start_session() as session:
        session.with_transaction(write)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=f"Reset private fixtures in {DB_NAME}")
    parser.add_argument("--day", required=True, type=date.fromisoformat)
    parser.add_argument("--reset", required=True, action="store_true")
    args = parser.parse_args()
    if not os.getenv("KHOA_BOOKING_MONGO_URI"):
        parser.error("Set KHOA_BOOKING_MONGO_URI to a dedicated test instance")
    if os.getenv("AUTH_DB", "studyspace") == DB_NAME:
        parser.error("Refusing to reset the configured application database")
    with MongoClient(os.environ["KHOA_BOOKING_MONGO_URI"], tz_aware=True,
                     serverSelectionTimeoutMS=5000) as client:
        reset(client[DB_NAME], args.day)
    print(f"R201 ready for {args.day} in {DB_NAME}")
