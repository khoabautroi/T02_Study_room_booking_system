"""PA4 clock, isolated MongoDB collections and a loopback OTP inbox."""

import contextlib
import datetime as dt
import os
import queue
import re
import secrets
import socket
from pathlib import Path
from unittest.mock import patch

import httpx
from aiosmtpd.controller import Controller
from fastapi.responses import JSONResponse
from features.bookings.api import booking_clock
from features.rooms.provision import provision
from main import app
from qa_runtime import LOCAL as VN
from qa_runtime import Scope, isolated, mongo, search_client, serve, write_json
from starlette.middleware.base import BaseHTTPMiddleware


def traced_app(trace, guest_only=False):
    async def log(request, call_next):
        path = request.url.path
        if guest_only and (
            request.method != "GET" or path not in ("/api/v1/rooms", "/api/v1/rooms/R201")
        ):
            return JSONResponse(status_code=403, content={"detail": "Room reads only"})
        response = await call_next(request)
        client = "android" if "okhttp" in request.headers.get("User-Agent", "").lower() else "local"
        trace.append(
            dict(
                at=dt.datetime.now(VN).isoformat(timespec="seconds"),
                client=client,
                method=request.method,
                path=path,
                day=request.query_params.get("day"),
                status=response.status_code,
            )
        )
        return response

    return BaseHTTPMiddleware(app, dispatch=log)


MON = dt.datetime(2026, 12, 7, 9, tzinfo=VN)
WED = "2026-12-09"
GROUP = ["99000001", "99000002", "99000003", "99000004"]


class Box:
    def __init__(self):
        self.q = queue.Queue()

    async def handle_DATA(self, server, session, envelope):
        match = re.search(rb"code is (\d{6})", envelope.content)
        if not match:
            return "550 Missing code"
        self.q.put((envelope.rcpt_tos[0], match.group(1).decode()))
        return "250 OK"


class Lab:
    def __init__(self, db, address, box, trace):
        self.trace = trace
        self.now = MON
        self.db, self.address, self.box = db, address, box
        self.http = httpx.Client(base_url=address + "/api/v1/", trust_env=False, timeout=45)

        self.tokens = {}

    def call(self, method, path, expected, body=None, role=None):
        a = self.http.request(method, path, json=body, headers=self.tokens.get(role, {}))
        if a.status_code != expected:
            raise AssertionError(
                (method, path, a.status_code, expected, str(a.json().get("detail", ""))[:100])
            )
        return a.json() if a.content else None

    def login(self, key, id):
        staff = key == "staff"
        address = "qa-library@hcmus.edu.vn" if staff else id + "@student.hcmus.edu.vn"
        self.db.accounts.insert_one(
            {"_id": id, "email": address, "role": "admin" if staff else "student"}
        )
        self.call("POST", "auth/request-otp", 202, {"email": address})
        who, code = self.box.q.get(timeout=5)
        assert who == address
        verified = self.call("POST", "auth/verify-otp", 200, {"email": address, "code": code})
        assert verified["user"]["id"] == id
        self.tokens[key] = {"Authorization": "Bearer " + verified["accessToken"]}

    def reset(self, *ids):
        if type(self.db) is not Scope:
            raise RuntimeError("QA collections only")

        self.now = MON
        for coll in ["holds", "bookings", "slots", "maintenance", "maintenance_notices", "rooms"]:
            self.db[coll].delete_many({})
        self.db.rooms.insert_many([dict(row) for row in self.catalogue if row["_id"] in ids])
        assert self.db.rooms.count_documents({}) == len(ids)

    def counts(self):
        return tuple(self.db[n].count_documents({}) for n in ("holds", "bookings", "slots"))

    def hold(self, room, start, end, day=WED, role="A", valid=True):
        body = dict(roomId=room, day=day, startHour=start, endHour=end)
        return self.call("POST", "bookings/hold", 201 if valid else 422, body, role)

    def reserve(self, room, start, end, day=WED):
        held = self.hold(room, start, end, day)
        assert dt.datetime.fromisoformat(
            held["expiresAt"].replace("Z", "+00:00")
        ) - self.now == dt.timedelta(minutes=5)
        done = self.call(
            "POST", "bookings/confirm", 201, dict(holdId=held["holdId"], participantIds=GROUP), "A"
        )
        assert (
            self.db.bookings.count_documents({"_id": done["bookingId"], "status": "confirmed"}) == 1
        )
        return done["bookingId"]

    def block(self, start, end, room="R201"):
        return self.call(
            "POST",
            "admin/maintenance",
            201,
            dict(day=WED, roomId=room, startHour=start, endHour=end, reason="PA4 dedicated test"),
            "staff",
        )

    def options(self, kind):
        self.reset("R201", "R202")
        if kind == "booking":
            self.reserve("R201", 11, 12)
        if kind == "maintenance":
            self.block(11, 12)
        if kind == "hold":
            self.hold("R201", 11, 12, role="B")

        if kind == "adjacent":
            self.reserve("R201", 12, 13)

    def short(self, empty=False):
        self.reset("R201", "R202")
        self.block(11, 12)
        self.reserve("R202", 9, 10)
        if empty:
            self.block(9, 10)

    def details(self):
        self.reset("R201")
        self.reserve("R201", 8, 9)
        self.block(14, 15)

    def search(self, start=10, end=12, day=WED):
        before = self.counts()
        data = dict(
            origin=self.address,
            now=int(self.now.timestamp() * 1000),
            query=dict(day=day, start=start, end=end, equipment=[], minSeats=0),
        )
        result = search_client(Path(__file__).with_name("search.mjs"), data)
        assert self.counts() == before
        return result


@contextlib.contextmanager
def lab(args):
    with mongo(args) as raw, isolated(raw, args.out / "cleanup.json") as db:
        db.auth_codes.create_index("expires", expireAfterSeconds=0)
        db.accounts.create_index("email", unique=True, sparse=True)
        provision(db)
        box = Box()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            smtpport = sock.getsockname()[1]
        smtp = Controller(box, hostname="127.0.0.1", port=smtpport)
        smtp.start()
        trace = []
        mail = {
            "AUTH_SECRET": secrets.token_hex(32),
            "EMAIL_PROVIDER": "smtp",
            "SMTP_HOST": "127.0.0.1",
            "SMTP_PORT": str(smtpport),
            "SMTP_FROM": "qa@example.test",
            "SMTP_USER": "",
        }
        try:
            with (
                patch.dict(os.environ, mail),
                serve(
                    traced_app(trace), db, args.api_port if args.mode == "android" else 0
                ) as address,
            ):
                session = Lab(db, address, box, trace)
                with session.http:
                    app.dependency_overrides[booking_clock] = lambda: lambda: session.now
                    session.catalogue = list(db.rooms.find())
                    session.login("A", GROUP[0])
                    session.login("B", GROUP[1])
                    session.login("staff", "QA-L1")
                    print(
                        "Local FastAPI +",
                        args.provider,
                        "+ isolated SMTP. Signed-in test accounts ready.",
                        flush=True,
                    )
                    yield session
        finally:
            smtp.stop()
            write_json(args.out / "http-trace.json", trace)
