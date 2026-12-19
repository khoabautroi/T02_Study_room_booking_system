"""StudySpace UC-05. Accounts are provisioned server-side."""
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import ssl
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from functools import lru_cache
from http.client import HTTPException as MailProtocolError, HTTPSConnection
from typing import Literal

import jwt
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)
ISSUER = "studyspace-api"
AUDIENCE = "studyspace-mobile"
COOLDOWN, LIFETIME, ATTEMPTS = 60, 300, 5


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254)


class Verification(Request):
    code: str = Field(pattern=r"^[0-9]{6}$")


class User(BaseModel):
    id: str
    role: Literal["student", "admin"]


def secret():
    key = os.getenv("AUTH_SECRET", "").encode()
    if len(key) < 32:
        raise HTTPException(503, "Authentication not configured")
    return key


@lru_cache
def database():
    uri = os.getenv("AUTH_MONGO_URI")
    if not uri:
        raise HTTPException(503, "Authentication not configured")
    db = MongoClient(uri, tz_aware=True, serverSelectionTimeoutMS=5000)[
        os.getenv("AUTH_DB", "studyspace")]
    try:
        db.auth_codes.create_index("expires", expireAfterSeconds=0)
        db.accounts.create_index("email", unique=True, sparse=True)
    except PyMongoError:
        raise HTTPException(503, "Account store unavailable") from None
    return db


def address(raw):
    email = raw.strip().lower()
    domain = email.partition("@")[2]
    if not re.fullmatch(r"[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9.-]+", email) or (
        domain not in {"student.hcmus.edu.vn", os.getenv("AUTH_STAFF_DOMAIN", "hcmus.edu.vn"),
                       os.getenv("AUTH_STUDENT_DOMAIN", "student.hcmus.edu.vn")}
    ):
        raise HTTPException(422, "University email required")
    return email


def lookup(db, query):
    return active_account(db.accounts.find_one(query))


def active_account(account):
    if not account or account.get("disabled"):
        return None
    role = account.get("role")
    if role not in ("Student", "Admin", "student", "admin"):
        return None
    account["role"] = role.lower()
    return account


def identity(account):
    # PA3 stores ObjectId and studentId. Khoa's test fixtures use MSSV as _id.
    identifier = str(account["_id"])
    if account["role"] == "student":
        identifier = account.get("studentId", account["_id"])
        if not isinstance(identifier, str) or not identifier.strip():
            raise HTTPException(403, "Student ID required")
    return User(id=identifier, role=account["role"])


def send_brevo(email, code):
    # Fixed HTTPS destination. Do not follow redirects, log the payload or retry
    # ambiguous failures via SMTP (the provider may have accepted the message).
    key = os.environ["BREVO_API_KEY"].strip()
    sender = os.environ["BREVO_FROM"].strip()
    if not key or not sender:
        raise ValueError("Missing Brevo configuration")
    payload = {
        "sender": {"name": "StudySpace", "email": sender},
        "to": [{"email": email}],
        "subject": "StudySpace sign-in",
        "textContent": f"Your StudySpace code is {code}. It expires in 5 minutes.",
    }
    connection = HTTPSConnection("api.brevo.com", timeout=10)
    try:
        connection.request("POST", "/v3/smtp/email", body=json.dumps(payload),
                           headers={"api-key": key, "Content-Type": "application/json",
                                    "Accept": "application/json"})
        with connection.getresponse() as response:
            if response.status != 201:
                raise OSError("Email provider rejected request")
    finally:
        connection.close()


def send(email, code):
    provider = os.getenv("EMAIL_PROVIDER", "smtp").strip().lower()
    if provider == "brevo":
        return send_brevo(email, code)
    if provider != "smtp":
        raise ValueError("Unsupported email provider")
    msg = EmailMessage()
    msg["From"] = os.environ["SMTP_FROM"]
    msg["To"] = email
    msg["Subject"] = "StudySpace sign-in"
    msg.set_content(f"Your StudySpace code is {code}. It expires in 5 minutes.")
    host = os.environ["SMTP_HOST"]
    with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=10) as smtp:
        if host not in {"127.0.0.1", "localhost", "::1"}:
            smtp.starttls(context=ssl.create_default_context())
        if os.getenv("SMTP_USER"):
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(msg)


def digest(email, nonce, code):
    return hmac.new(secret(), f"otp:{nonce}:{email}:{code}".encode(), hashlib.sha256).hexdigest()


def first_login_id(email):
    # Only the canonical student mailbox binds an MSSV without staff approval.
    match = re.fullmatch(r"([0-9]{8})@student[.]hcmus[.]edu[.]vn", email)
    return match[1] if match else None


def provision_student(db, email):
    # Called only after atomically consuming a valid, single-use challenge.
    sid = first_login_id(email)
    if not sid:
        return None
    # Respect existing bindings, including disabled accounts and legacy IDs.
    if db.accounts.find_one({"$or": [{"email": email}, {"studentId": sid}, {"_id": sid}]}):
        return None
    account = {"email": email, "role": "student", "studentId": sid,
               "createdAt": datetime.now(UTC)}
    try:
        # Canonical address per MSSV + unique email index protect parallel inserts.
        # Never update or sign in an account created during the OTP window.
        account["_id"] = db.accounts.insert_one(account).inserted_id
    except DuplicateKeyError:
        return None
    return account


@router.post("/request-otp", status_code=202)
def request_otp(body: Request, db=Depends(database)):
    email = address(body.email)
    secret()
    result = {"retryAfter": COOLDOWN}
    existing = db.accounts.find_one({"email": email})
    if existing is None:
        if not first_login_id(email):
            return result  # Staff and noncanonical addresses need provisioning.
        owner = None
    elif active_account(existing):
        owner = existing["_id"]
        if owner is None:
            return result
    else:
        return result  # Never re-enrol a disabled or unsupported account.
    now = datetime.now(UTC)
    code = f"{secrets.randbelow(1000000):06d}"
    nonce = secrets.token_hex(16)
    try:
        db.auth_codes.replace_one(
            {"_id": email, "retry": {"$lte": now}},
            {"_id": email, "owner": owner, "nonce": nonce,
             "digest": digest(email, nonce, code), "remaining": ATTEMPTS,
             "expires": now + timedelta(seconds=LIFETIME),
             "retry": now + timedelta(seconds=COOLDOWN)}, upsert=True)
    except DuplicateKeyError:
        raise HTTPException(429, "Wait before requesting another code",
                            headers={"Retry-After": str(COOLDOWN)}) from None
    try:
        send(email, code)
    except (KeyError, OSError, ValueError, MailProtocolError, smtplib.SMTPException):
        db.auth_codes.delete_one({"_id": email, "nonce": nonce})
        raise HTTPException(503, "Email delivery failed") from None
    return result


@router.post("/verify-otp")
def verify(body: Verification, response: Response, db=Depends(database)):
    email = address(body.email)
    invalid = HTTPException(401, "Invalid or expired code")
    challenge = db.auth_codes.find_one({"_id": email})
    if not challenge:
        raise invalid
    match = {"_id": email, "nonce": challenge["nonce"],
             "expires": {"$gt": datetime.now(UTC)}, "remaining": {"$gt": 0}}
    if not hmac.compare_digest(challenge["digest"], digest(email, challenge["nonce"], body.code)):
        db.auth_codes.update_one(match, {"$inc": {"remaining": -1}})
        raise invalid
    # Only one simultaneous verification can consume this challenge.
    if not db.auth_codes.find_one_and_update(match, {"$set": {"remaining": 0, "digest": ""}}):
        raise invalid
    if "owner" not in challenge:
        raise invalid
    if challenge["owner"] is None:
        account = provision_student(db, email)
    else:
        account = lookup(db, {"_id": challenge["owner"], "email": email})
    if not account:
        raise invalid
    now = datetime.now(UTC)
    user = identity(account)
    token = jwt.encode({"sub": str(account["_id"]), "oid": isinstance(account["_id"], ObjectId), "iss": ISSUER, "aud": AUDIENCE,
                        "iat": now, "exp": now + timedelta(hours=1)}, secret(), algorithm="HS256")
    response.headers["Cache-Control"] = "no-store"
    return {"accessToken": token, "tokenType": "Bearer",
            "user": user}


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                 db=Depends(database)) -> User:
    invalid = HTTPException(401, "Sign in required", headers={"WWW-Authenticate": "Bearer"})
    if not credentials:
        raise invalid
    try:
        claims = jwt.decode(credentials.credentials, secret(), algorithms=["HS256"],
                            issuer=ISSUER, audience=AUDIENCE,
                            options={"require": ["exp", "iat", "sub"]})
    except jwt.InvalidTokenError:
        raise invalid from None
    key = ObjectId(claims["sub"]) if claims.get("oid") else claims["sub"]
    account = lookup(db, {"_id": key})
    if not account:
        raise invalid
    return identity(account)


def student_id(user: User = Depends(current_user)) -> str:
    if user.role != "student":
        raise HTTPException(403, "Student required")
    return user.id


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Librarian required")
    return user


def check_owner(user: User, owner_id: str):
    if user.role != "admin" and user.id != owner_id:
        raise HTTPException(403, "Not your booking")


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user
