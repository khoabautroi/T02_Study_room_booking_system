"""Reset only Khoa's dedicated booking fixtures. Stop sandbox clients first."""
import argparse
from datetime import date, datetime, time
from hashlib import sha256
from secrets import token_urlsafe

from .service import DB_NAME, LOCAL, database


def reset(db, day):
    # Create collections outside a transaction for replica sets and Atlas.
    for name in ("rooms", "slots", "accounts", "holds", "bookings"):
        if name not in db.list_collection_names():
            db.create_collection(name)
    tokens = {f"9900000{i}": token_urlsafe(32) for i in range(1, 6)}

    def write(session):
        for name in ("rooms", "slots", "accounts", "holds", "bookings"):
            db[name].delete_many({}, session=session)
        db.rooms.insert_one({"_id": "R201", "floor": 2}, session=session)
        db.slots.insert_many([
            {"_id": {"room": "R201", "hour": datetime.combine(day, time(hour), LOCAL)},
             "kind": "free"} for hour in (10, 11)], session=session)
        db.accounts.insert_many([{"_id": mssv, "tokenHash": sha256(token.encode()).hexdigest()}
                                 for mssv, token in tokens.items()], session=session)

    with db.client.start_session() as session:
        session.with_transaction(write)
    return tokens


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=f"Reset fixtures and rotate test sessions in {DB_NAME}")
    parser.add_argument("--day", required=True, type=date.fromisoformat)
    parser.add_argument("--reset", required=True, action="store_true")
    args = parser.parse_args()
    sessions = reset(database(), args.day)
    for mssv in ("99000001", "99000002"):
        print(f"{mssv} test bearer: {sessions[mssv]}")
