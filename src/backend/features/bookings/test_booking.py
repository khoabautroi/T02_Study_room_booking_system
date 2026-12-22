"""Integration checks on a disposable database on a local MongoDB replica set."""

import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pymongo import MongoClient

from features.auth import api as auth
from features.bookings.api import booking_clock, database
from features.bookings.seed import reset
from features.bookings.service import LOCAL, acquire, confirm, room_hours, valid_roster
from main import app

NOW = datetime(2026, 12, 11, 9, tzinfo=LOCAL)
DAY = (NOW + timedelta(days=1)).date()
A, B, C, D = [f"9900000{i}" for i in range(1, 5)]
GROUP = [A, B, C, D]


class Rules(unittest.TestCase):
    def test_interval(self):
        for day, start, end in [
            (DAY, 6, 8),
            (DAY, 16, 18),
            (DAY, 9, 9),
            (DAY + timedelta(days=7), 10, 11),
            (NOW.date(), 8, 9),
        ]:
            with self.subTest(day=day, start=start, end=end), self.assertRaises(HTTPException):
                room_hours(day, start, end, NOW)
        self.assertEqual(len(room_hours(DAY, 7, 17, NOW)), 10)

    def test_roster(self):
        for group in ([A, B, C], [A, B, C, D, A], [B, C, D, "99000005"], [A, B, C, " "]):
            with self.subTest(group=group), self.assertRaises(HTTPException):
                valid_roster(A, group)
        valid_roster(A, GROUP)


@unittest.skipUnless(
    os.getenv("KHOA_LOCAL_TEST_PORT"), "Set KHOA_LOCAL_TEST_PORT for replica-set tests"
)
class Transactions(unittest.TestCase):
    def setUp(self):
        port = int(os.environ["KHOA_LOCAL_TEST_PORT"])
        self.client = MongoClient("127.0.0.1", port, tz_aware=True, serverSelectionTimeoutMS=4000)
        self.db = self.client["khoa_booking_test_" + uuid4().hex]
        self.addCleanup(self.client.close)
        self.addCleanup(self.client.drop_database, self.db.name)
        reset(self.db, DAY)
        self.now = NOW
        app.dependency_overrides[database] = lambda: self.db
        app.dependency_overrides[auth.database] = lambda: self.db
        app.dependency_overrides[booking_clock] = lambda: lambda: self.now
        self.addCleanup(app.dependency_overrides.clear)
        self.enterContext(patch.dict(os.environ, AUTH_SECRET=uuid4().hex))
        self.http = self.enterContext(TestClient(app))

    def login(self, sid=A):
        email = self.db.accounts.find_one({"_id": sid})["email"]
        with patch.object(auth, "send") as inbox:
            response = self.http.post("/api/v1/auth/request-otp", json={"email": email})
            self.assertEqual(response.status_code, 202)
            code = inbox.call_args.args[1]
        response = self.http.post("/api/v1/auth/verify-otp", json={"email": email, "code": code})
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json()["accessToken"]}

    def hold(self, who=A, now=NOW):
        return acquire(self.db, who, "R201", DAY, 10, 12, lambda: now)["holdId"]

    def test_confirm_replay_and_owner(self):
        hold = self.hold()
        with self.assertRaises(HTTPException):
            confirm(self.db, B, hold, GROUP, lambda: NOW)
        result = confirm(self.db, A, hold, GROUP, lambda: NOW + timedelta(seconds=299))
        with self.assertRaises(HTTPException):
            confirm(self.db, A, hold, GROUP, lambda: NOW)
        self.assertEqual(self.db.slots.count_documents({"sourceId": result["bookingId"]}), 2)
        self.assertEqual(self.db.bookings.count_documents({}), 1)

    def test_expiry_reclaims_without_cleanup(self):
        hold = self.hold()
        expiry = NOW + timedelta(minutes=5)
        with self.assertRaises(HTTPException):
            confirm(self.db, A, hold, GROUP, lambda: expiry)
        fresh = self.hold(B, expiry)
        self.assertEqual(self.db.slots.count_documents({"sourceId": fresh}), 2)

    def test_partial_conflict_rolls_back(self):
        second = {"room": "R201", "hour": datetime(2026, 12, 12, 11, tzinfo=LOCAL)}
        for kind in ("maintenance", "booking"):
            self.db.slots.update_one({"_id": second}, {"$set": {"kind": kind}})
            with self.assertRaises(HTTPException):
                self.hold()
            self.assertEqual(self.db.slots.count_documents({"kind": "free"}), 1)
            self.assertEqual(self.db.holds.count_documents({}), 0)

    def test_race(self):
        gate = Barrier(2, timeout=10)

        def compete(who):
            gate.wait()
            try:
                hold = self.hold(who)
                confirm(self.db, who, hold, GROUP, lambda: NOW)
                return 201
            except HTTPException as exc:
                return exc.status_code

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(compete, [A, B])), [201, 409])
        self.assertEqual(self.db.bookings.count_documents({}), 1)
        self.assertEqual(self.db.slots.count_documents({"kind": "booking"}), 2)

    def test_http_booking(self):
        headers = self.login()
        client = self.http
        interval = {"roomId": "R201", "day": DAY.isoformat(), "startHour": 10, "endHour": 12}
        url = "/api/v1/bookings/hold"
        self.assertEqual(client.post(url, json=interval, headers=self.login("L1")).status_code, 403)
        self.assertEqual(client.post(url, json=interval).status_code, 401)
        invalid = dict(interval, startHour=10.5)
        self.assertEqual(client.post(url, json=invalid, headers=headers).status_code, 422)
        response = client.post(url, json=interval, headers=headers)
        self.assertEqual(response.status_code, 201, response.text)
        body = {"holdId": response.json()["holdId"], "participantIds": GROUP}
        response = client.post("/api/v1/bookings/confirm", json=body, headers=headers)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["status"], "confirmed")

    def test_guest_schedule_tracks_expiry_booking_and_maintenance(self):
        def read():
            result = self.http.get(
                "/api/v1/bookings/availability", params={"roomId": "R201", "day": DAY}
            )
            self.assertEqual(result.status_code, 200)
            return result.json()["busy"]

        self.assertEqual(read(), [])
        self.hold()
        self.assertEqual(
            read(), [{"startHour": h, "endHour": h + 1, "kind": "hold"} for h in (10, 11)]
        )
        self.now += timedelta(minutes=5)
        self.assertEqual(read(), [])
        confirm(self.db, B, self.hold(B, self.now), GROUP, lambda: self.now)
        self.db.slots.insert_one(
            {
                "_id": {"room": "R201", "hour": datetime(2026, 12, 12, 12, tzinfo=LOCAL)},
                "kind": "maintenance",
            }
        )
        self.assertEqual([slot["kind"] for slot in read()], ["booking", "booking", "maintenance"])

    def reserve(self):
        result = confirm(self.db, A, self.hold(), GROUP, lambda: NOW)
        return "/api/v1/bookings/" + result["bookingId"]

    def test_edit_owner_permissions_and_atomic_move(self):
        url = self.reserve()
        owner = self.login()
        changes = {"participantIds": [A, B, C, "99000005"]}
        self.assertEqual(self.http.patch(url, headers=self.login(B), json=changes).status_code, 403)
        self.assertEqual(self.http.patch(url, headers=owner, json={"ownerId": B}).status_code, 422)
        self.assertEqual(self.http.patch(url, headers=owner, json=changes).status_code, 200)
        self.assertEqual(self.db.bookings.find_one()["participantIds"], changes["participantIds"])
        self.db.slots.insert_one(
            {
                "_id": {"room": "R201", "hour": datetime(2026, 12, 12, 12, tzinfo=LOCAL)},
                "kind": "maintenance",
            }
        )
        before = self.db.bookings.find_one()
        response = self.http.patch(url, headers=owner, json={"endHour": 13})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.db.bookings.find_one(), before)
        self.assertEqual(self.db.slots.count_documents({"sourceId": before["_id"]}), 2)
        response = self.http.patch(
            url, headers=self.login("L1"), json={"startHour": 9, "endHour": 11}
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["ownerId"], A)
        self.assertEqual(
            sorted(
                s["_id"]["hour"].astimezone(LOCAL).hour
                for s in self.db.slots.find({"kind": "booking"})
            ),
            [9, 10],
        )

    def test_cancel_at_24_hours_and_retry(self):
        url = self.reserve()
        owner = self.login()
        self.now = datetime(2026, 12, 11, 10, tzinfo=LOCAL)
        self.assertEqual(self.http.delete(url, headers=self.login(B)).status_code, 403)
        self.assertEqual(self.http.delete(url, headers=owner).status_code, 200)
        self.assertEqual(self.http.delete(url, headers=owner).status_code, 409)
        self.assertEqual(self.db.booking_notices.count_documents({}), 0)
        self.hold(B, self.now)

    def test_late_cancel_creates_one_admin_notice(self):
        url = self.reserve()
        owner = self.login()
        self.now = datetime(2026, 12, 11, 10, 0, 1, tzinfo=LOCAL)
        self.assertEqual(self.http.delete(url, headers=owner).status_code, 200)
        self.assertEqual(self.db.slots.count_documents({}), 0)
        notices = "/api/v1/bookings/notices"
        self.assertEqual(self.http.get(notices, headers=owner).status_code, 403)
        result = self.http.get(notices, headers=self.login("L1")).json()
        self.assertEqual([n["bookingId"] for n in result], [url.split("/")[-1]])
        self.hold(B, self.now)

    def test_personal_booking_history_and_in_progress(self):
        self.reserve()
        headers = self.login()
        url = "/api/v1/bookings/mine"
        self.assertEqual(
            self.http.get(url, headers=self.login("99000005")).json(), {"current": [], "history": []}
        )
        self.assertEqual(self.http.get(url, headers=self.login("L1")).status_code, 403)

        def mine():
            return self.http.get(url, headers=headers).json()

        self.assertTrue(mine()["current"][0]["editable"])
        self.now = datetime(2026, 12, 12, 9, tzinfo=LOCAL)
        self.assertTrue(mine()["current"][0]["lateCancellation"])
        self.now += timedelta(hours=1)
        self.assertFalse(mine()["current"][0]["editable"])
        self.now += timedelta(hours=2)
        self.assertEqual(mine()["current"], [])
        self.assertEqual(mine()["history"][0]["ownerId"], A)

    def test_member_calendar_follows_roster_without_granting_write_access(self):
        booking = self.reserve()
        mine = "/api/v1/bookings/mine"
        owner, member, new_member = self.login(A), self.login(B), self.login("99000005")
        self.now = datetime(2026, 12, 12, 9, tzinfo=LOCAL)

        def schedule(headers):
            response = self.http.get(mine, headers=headers)
            self.assertEqual(response.status_code, 200)
            return response.json()

        original, = schedule(owner)["current"]
        self.assertTrue(original["editable"] and original["lateCancellation"])
        shared = dict(original, editable=False, lateCancellation=False)
        self.assertEqual(schedule(member), {"current": [shared], "history": []})
        empty = {"current": [], "history": []}
        self.assertEqual(schedule(new_member), empty)
        changes = {"participantIds": [A, "99000005", C, D]}
        self.assertEqual(self.http.patch(booking, headers=member, json=changes).status_code, 403)
        self.assertEqual(self.http.delete(booking, headers=member).status_code, 403)
        self.assertEqual(self.http.patch(booking, headers=owner, json=changes).status_code, 200)
        self.assertEqual(schedule(member), empty)
        updated = dict(shared, **changes)
        self.assertEqual(schedule(new_member)["current"], [updated])
        self.assertEqual(self.http.delete(booking, headers=owner).status_code, 200)
        self.assertEqual(schedule(new_member), {
            "current": [], "history": [dict(updated, status="cancelled")],
        })
        self.assertEqual(schedule(member), empty)

    def test_cancelled_booking_in_history(self):
        url = self.reserve()
        headers = self.login()
        self.assertEqual(self.http.delete(url, headers=headers).status_code, 200)
        mine = self.http.get("/api/v1/bookings/mine", headers=headers).json()
        self.assertEqual(mine["current"], [])
        self.assertEqual(mine["history"][0]["status"], "cancelled")

    def test_partial_overlap_race_leaves_no_stranded_hour(self):
        gate = Barrier(2, timeout=10)

        def compete(owner, start):
            gate.wait()
            try:
                held = acquire(self.db, owner, "R201", DAY, start, start + 2, lambda: NOW)
                return confirm(self.db, owner, held["holdId"], GROUP, lambda: NOW)["bookingId"]
            except HTTPException as exc:
                self.assertEqual(exc.status_code, 409)
                return None

        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(compete, (A, B), (10, 11)))
        self.assertEqual(results.count(None), 1)
        winner = self.db.bookings.find_one()
        self.assertIn(winner["_id"], results)
        self.assertEqual(self.db.bookings.count_documents({}), 1)
        self.assertEqual(self.db.holds.count_documents({}), 1)
        self.assertEqual(self.db.slots.count_documents({"kind": "hold"}), 0)
        start = 10 if winner["owner"] == A else 11
        slots = list(self.db.slots.find({"kind": "booking"}))
        self.assertEqual(
            sorted(s["_id"]["hour"].astimezone(LOCAL).hour for s in slots), [start, start + 1]
        )
        self.assertEqual({s["sourceId"] for s in slots}, {winner["_id"]})

    def test_confirmation_rolls_back_if_one_hour_changes_owner(self):
        hold_id = self.hold()
        self.db.slots.update_one(
            {"_id.hour": datetime(2026, 12, 12, 11, tzinfo=LOCAL)},
            {"$set": {"kind": "booking", "sourceId": "other"}},
        )
        before = list(self.db.slots.find().sort("_id.hour", 1))
        with self.assertRaises(HTTPException) as error:
            confirm(self.db, A, hold_id, GROUP, lambda: NOW)
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.db.bookings.count_documents({}), 0)
        self.assertEqual(self.db.holds.find_one({"_id": hold_id})["state"], "active")
        self.assertEqual(list(self.db.slots.find().sort("_id.hour", 1)), before)
