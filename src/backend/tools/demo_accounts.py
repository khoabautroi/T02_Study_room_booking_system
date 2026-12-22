"""Local operator tool for the approved PA5 test inboxes. No HTTP registration route."""

import argparse
import os
import re
from urllib.parse import urlsplit

from dotenv import load_dotenv
from fastapi import HTTPException
from pymongo.errors import PyMongoError

from features.auth.api import address, database


def accounts_for(student_email, student_id, admin_email):
    student, admin = address(student_email), address(admin_email)
    if student == admin:
        raise ValueError("Student and admin need different inboxes.")
    if not re.fullmatch(r"[0-9]+", student_id):
        raise ValueError("Enter the student ID as digits, including any leading zero.")
    return [
        {"email": student, "studentId": student_id, "role": "student"},
        {"email": admin, "role": "admin"},
    ]


def add_missing(db, records):
    """Insert the pair atomically. Never grant a new role to an existing account."""

    def write(session):
        created = 0
        for record in records:
            email = record["email"]
            current = db.accounts.find_one({"email": email}, session=session)
            if current:
                if (
                    current.get("disabled")
                    or current.get("role")
                    not in (record["role"], record["role"].title())
                    or (
                        "studentId" in record
                        and current.get("studentId", str(current["_id"]))
                        != record["studentId"]
                    )
                ):
                    raise ValueError(
                        "Existing account conflicts with the requested identity."
                    )
                continue
            if record["role"] == "student":
                sid = record["studentId"]
                if db.accounts.find_one(
                    {"$or": [{"studentId": sid}, {"_id": sid}]}, session=session
                ):
                    raise ValueError(
                        "Student ID is already assigned to another account."
                    )
            db.accounts.insert_one(record.copy(), session=session)
            created += 1
        return created

    with db.client.start_session() as session:
        return session.with_transaction(write)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True)
    args = parser.parse_args()
    load_dotenv(".env", override=True, interpolate=False)
    uri = os.environ.get("AUTH_MONGO_URI", "")
    if (
        not uri
        or args.database != os.getenv("AUTH_DB")
        or args.database != "studyspace"
    ):
        parser.error("Set AUTH_MONGO_URI and explicitly select AUTH_DB=studyspace.")
    if os.getenv("KHOA_BOOKING_MONGO_URI"):
        parser.error("Remove the isolated fixture URI before staging.")
    records = accounts_for(
        input("Approved student email: "),
        input("Student ID: ").strip(),
        input("Approved admin email: "),
    )
    print(f"Target: {urlsplit(uri).hostname} / {args.database}")
    for record in records:
        print(record["role"], record["email"], record.get("studentId", ""))
    if input("Type ADD to create these accounts, or Enter to cancel: ") != "ADD":
        print("Cancelled. No changes.")
        return
    print("Accounts created:", add_missing(database(), records))


if __name__ == "__main__":
    try:
        main()
    except (HTTPException, ValueError, PyMongoError) as error:
        raise SystemExit(
            "Check the inboxes, existing identities and Atlas configuration. "
            f"Error: {type(error).__name__}"
        ) from None
