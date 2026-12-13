"""Offline integration checks with real SMTP on loopback and an isolated Mongo double."""
import re
import secrets
import socket
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from queue import Queue

import mongomock
import pytest
from aiosmtpd.controller import Controller
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from features.auth import api

EMAIL = "99000001@student.hcmus.edu.vn"
ADMIN = "library@hcmus.edu.vn"
REQUEST = "/api/v1/auth/request-otp"
VERIFY = "/api/v1/auth/verify-otp"
ME = "/api/v1/auth/me"


class Inbox:
    def __init__(self):
        self.mail = Queue()

    async def handle_DATA(self, server, session, envelope):
        self.mail.put((envelope.rcpt_tos, envelope.content))
        return "250 OK"


def fixtures():
    db = mongomock.MongoClient(tz_aware=True).studyspace
    db.accounts.insert_many([
        {"_id": "99000001", "email": EMAIL, "role": "student"},
        {"_id": "L1", "email": ADMIN, "role": "admin"}])
    return db


@pytest.fixture
def lab(monkeypatch):
    db = fixtures()
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[api.database] = lambda: db

    @app.get("/admin")
    def admin(user=Depends(api.require_admin)):
        return user

    @app.get("/student")
    def student(owner=Depends(api.student_id)):
        return owner

    @app.get("/booking/{owner}")
    def manage(owner: str, user=Depends(api.current_user)):
        api.check_owner(user, owner)

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    box = Inbox()
    smtp = Controller(box, hostname="127.0.0.1", port=port)
    for key, value in {"SMTP_HOST": "127.0.0.1", "SMTP_PORT": str(port),
                       "SMTP_FROM": "studyspace@example.test", "AUTH_STAFF_DOMAIN": "hcmus.edu.vn",
                       "SMTP_USER": "", "AUTH_SECRET": secrets.token_hex(32)}.items():
        monkeypatch.setenv(key, value)
    smtp.start()
    try:
        with TestClient(app) as client:
            yield client, db, box
    finally:
        smtp.stop()


def request(lab, email=EMAIL):
    client, _, box = lab
    res = client.post(REQUEST, json={"email": email})
    assert res.status_code == 202 and res.json() == {"retryAfter": 60}
    to, message = box.mail.get(timeout=2)
    assert to == [email] and box.mail.empty()
    return re.search(rb"code is (\d{6})\.", message)[1].decode()


def verify(client, code, email=EMAIL):
    return client.post(VERIFY, json={"email": email, "code": code})


def test_student(lab):
    c, db, _ = lab
    assert c.get(ME).status_code == c.get("/admin").status_code == 401
    assert c.post(REQUEST, json={"email": EMAIL + ".invalid"}).status_code == 422
    assert c.post(REQUEST, json={"email": EMAIL, "role": "admin"}).status_code == 422
    code = request(lab)
    assert c.get(ME).status_code == 401
    assert c.post(REQUEST, json={"email": EMAIL}).status_code == 429
    assert verify(c, "123").status_code == 422
    assert verify(c, f"{(int(code)+1)%1000000:06d}").status_code == 401
    token = verify(c, code).json()["accessToken"]
    assert verify(c, code).status_code == 401
    assert c.get(ME, headers={"Authorization": "Bearer " + token + "bad"}).status_code == 401
    c.headers["Authorization"] = "Bearer " + token
    assert c.get(ME).json() == {"id": "99000001", "role": "student"}
    assert c.get("/student").json() == "99000001"
    assert c.get("/admin").status_code == c.get("/booking/99000002").status_code == 403
    assert c.get("/booking/99000001").status_code == 200
    db.accounts.update_one({"_id": "99000001"}, {"$set": {"disabled": True}})
    assert c.get(ME).status_code == 401


def test_admin(lab):
    c, db, _ = lab
    token = verify(c, request(lab, ADMIN), ADMIN).json()["accessToken"]
    c.headers["Authorization"] = "Bearer " + token
    assert c.get("/admin").status_code == c.get("/booking/99000002").status_code == 200
    assert c.get("/student").status_code == 403
    db.accounts.update_one({"_id": "L1"}, {"$set": {"role": "student"}})
    assert c.get("/admin").status_code == 403


def test_expired(lab):
    c, db, _ = lab
    code = request(lab)
    db.auth_codes.update_one({}, {"$set": {"expires": datetime.now(UTC)-timedelta(seconds=1)}})
    assert verify(c, code).status_code == 401


def test_attempt_limit(lab):
    c, _, _ = lab
    code = request(lab)
    for _ in range(5):
        assert verify(c, f"{(int(code)+1)%1000000:06d}").status_code == 401
    assert verify(c, code).status_code == 401


def test_concurrent(lab):
    c, _, _ = lab
    code = request(lab)
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(lambda _: verify(c, code).status_code, range(2))) == [200, 401]


def test_mail_failure(lab, monkeypatch):
    c, db, _ = lab
    monkeypatch.delenv("SMTP_FROM")
    assert c.post(REQUEST, json={"email": EMAIL}).status_code == 503
    assert db.auth_codes.count_documents({}) == 0


def test_pa3_account(lab):
    c, db, _ = lab
    db.accounts.delete_one({"email": EMAIL})
    db.accounts.insert_one({"role": "Student", "studentId": "99000001", "email": EMAIL})
    token = verify(c, request(lab)).json()["accessToken"]
    c.headers["Authorization"] = "Bearer " + token
    assert c.get("/student").json() == "99000001"


if __name__ == "__main__":
    # Opt-in loopback demo. No real recipients, Atlas credentials or fixed codes.
    import os
    import uvicorn
    from main import app

    os.environ.update(AUTH_SECRET=secrets.token_hex(32), SMTP_HOST="127.0.0.1",
                      SMTP_PORT="18026", SMTP_USER="", SMTP_FROM="demo@example.test",
                      AUTH_STAFF_DOMAIN="hcmus.edu.vn")
    store = fixtures()
    app.dependency_overrides[api.database] = lambda: store

    class DemoInbox:
        async def handle_DATA(self, server, session, envelope):
            print("LOCAL TEST MAIL ONLY", envelope.rcpt_tos, envelope.content.decode(), flush=True)
            return "250 OK"

    inbox = Controller(DemoInbox(), hostname="127.0.0.1", port=18026)
    inbox.start()
    try:
        uvicorn.run(app, host="127.0.0.1", port=8000)
    finally:
        inbox.stop()
