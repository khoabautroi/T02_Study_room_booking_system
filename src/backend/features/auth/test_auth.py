"""Offline integration checks with real SMTP on loopback and an isolated Mongo double."""
import json
import re
import secrets
import socket
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from queue import Queue
from unittest.mock import MagicMock, Mock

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
    monkeypatch.setenv("EMAIL_PROVIDER", "smtp")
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


@pytest.fixture
def mail_api(monkeypatch):
    monkeypatch.setenv("EMAIL_PROVIDER", "brevo")
    monkeypatch.setenv("BREVO_API_KEY", "test-key")
    monkeypatch.setenv("BREVO_FROM", "sender@example.test")
    transport = Mock()
    response = MagicMock()
    response.__enter__.return_value = response
    response.status = 201
    transport.return_value.getresponse.return_value = response
    monkeypatch.setattr(api, "HTTPSConnection", transport)
    return transport, response


def test_brevo_login(lab, mail_api):
    client, _, inbox = lab
    transport, _ = mail_api
    assert client.post(REQUEST, json={"email": EMAIL}).status_code == 202
    transport.assert_called_once_with("api.brevo.com", timeout=10)
    conn = transport.return_value
    conn.close.assert_called_once()
    call = conn.request.call_args
    assert call.args == ("POST", "/v3/smtp/email")
    assert call.kwargs["headers"]["api-key"] == "test-key"
    payload = json.loads(call.kwargs["body"])
    assert payload["to"] == [{"email": EMAIL}]
    assert payload["sender"]["email"] == "sender@example.test"
    code = re.search(r"code is (\d{6})\.", payload["textContent"])[1]
    assert verify(client, code).status_code == 200
    assert verify(client, code).status_code == 401
    assert inbox.mail.empty()


@pytest.mark.parametrize("failure", [302, 401, 429, 503, "timeout", "no_key", "no_sender"])
def test_brevo_failure(lab, mail_api, monkeypatch, failure):
    client, db, inbox = lab
    transport, response = mail_api
    if failure == "timeout":
        transport.return_value.request.side_effect = TimeoutError
    elif failure == "no_key":
        monkeypatch.delenv("BREVO_API_KEY")
    elif failure == "no_sender":
        monkeypatch.delenv("BREVO_FROM")
    else:
        response.status = failure
    result = client.post(REQUEST, json={"email": EMAIL})
    assert result.status_code == 503
    assert result.json() == {"detail": "Email delivery failed"}
    assert db.auth_codes.count_documents({}) == 0
    assert inbox.mail.empty()


def test_booking_and_auth_share_atlas(monkeypatch):
    from features.bookings import service
    monkeypatch.setenv("AUTH_MONGO_URI", "mongodb://localhost")
    monkeypatch.setenv("AUTH_DB", "studyspace_integration")
    monkeypatch.setenv("KHOA_BOOKING_MONGO_URI", "invalid-fixtures-only")
    monkeypatch.setattr(api, "MongoClient", mongomock.MongoClient)
    api.database.cache_clear()
    try:
        assert service.database() is api.database()
        assert service.database().name == "studyspace_integration"
    finally:
        api.database.cache_clear()


NEW = "99000002@student.hcmus.edu.vn"


def test_first_login_then_return(lab):
    client, db, _ = lab
    code = request(lab, NEW)
    assert db.accounts.count_documents({"email": NEW}) == 0
    assert client.post(REQUEST, json={"email": NEW}).status_code == 429
    wrong = f"{(int(code) + 1) % 1000000:06d}"
    assert verify(client, wrong, NEW).status_code == 401
    assert db.accounts.find_one({"email": NEW}) is None
    login = verify(client, code, NEW)
    assert login.status_code == 200
    account = db.accounts.find_one({"email": NEW})
    assert account["studentId"] == "99000002" and account["role"] == "student"
    assert isinstance(account["createdAt"], datetime)
    assert verify(client, code, NEW).status_code == 401
    client.headers["Authorization"] = "Bearer " + login.json()["accessToken"]
    assert client.get(ME).json() == {"id": "99000002", "role": "student"}
    assert client.get("/admin").status_code == 403
    db.auth_codes.delete_one({"_id": NEW})  # Simulate elapsed cooldown.
    assert verify(client, request(lab, NEW), NEW).status_code == 200
    assert list(db.accounts.find({"email": NEW})) == [account]


def test_first_login_expired(lab):
    client, db, _ = lab
    code = request(lab, NEW)
    db.auth_codes.update_one({"_id": NEW}, {"$set": {"expires": datetime.now(UTC)-timedelta(seconds=1)}})
    assert verify(client, code, NEW).status_code == 401
    assert db.accounts.find_one({"email": NEW}) is None


def test_first_login_parallel(lab):
    client, db, _ = lab
    code = request(lab, NEW)
    with ThreadPoolExecutor(2) as pool:
        statuses = pool.map(lambda _: verify(client, code, NEW).status_code, range(2))
        assert sorted(statuses) == [200, 401]
    assert db.accounts.count_documents({"studentId": "99000002"}) == 1


@pytest.mark.parametrize("address", ["other@hcmus.edu.vn", "99000002@hcmus.edu.vn",
                                     "abc@student.hcmus.edu.vn", "99000002+alt@student.hcmus.edu.vn"])
def test_no_unapproved_signup(lab, address):
    client, db, inbox = lab
    assert client.post(REQUEST, json={"email": address}).status_code == 202
    assert inbox.mail.empty()
    assert db.auth_codes.find_one({"_id": address}) is None
    assert db.accounts.find_one({"email": address}) is None


def test_disabled_cannot_register_again(lab):
    client, db, inbox = lab
    db.accounts.update_one({"email": EMAIL}, {"$set": {"disabled": True}})
    assert client.post(REQUEST, json={"email": EMAIL}).status_code == 202
    assert inbox.mail.empty() and db.auth_codes.count_documents({}) == 0


@pytest.mark.parametrize("conflict", [
    {"email": NEW, "role": "admin"},
    {"email": NEW, "role": "student", "disabled": True},
    {"email": "old@student.hcmus.edu.vn", "studentId": "99000002", "role": "student"},
    {"_id": "99000002", "role": "student"},
])
def test_first_login_conflicts_fail_closed(lab, conflict):
    client, db, _ = lab
    code = request(lab, NEW)
    db.accounts.insert_one(conflict.copy())
    before = list(db.accounts.find())
    assert verify(client, code, NEW).status_code == 401
    assert list(db.accounts.find()) == before


def test_first_login_brevo_rejected(lab, mail_api):
    client, db, _ = lab
    mail_api[1].status = 503
    assert client.post(REQUEST, json={"email": NEW}).status_code == 503
    assert db.auth_codes.find_one({"_id": NEW}) is None
    assert db.accounts.find_one({"email": NEW}) is None


if __name__ == "__main__":
    # Opt-in loopback demo. No real recipients, Atlas credentials or fixed codes.
    import os
    import uvicorn
    from main import app

    os.environ.update(EMAIL_PROVIDER="smtp", AUTH_SECRET=secrets.token_hex(32), SMTP_HOST="127.0.0.1",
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
