"""Shared loopback API, database isolation and TypeScript execution."""

import datetime as dt
import json
import os
import re
import secrets
import socket
import subprocess
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
LOCAL = dt.timezone(dt.timedelta(hours=7))
COLLECTIONS = (
    "accounts",
    "auth_codes",
    "rooms",
    "bookings",
    "holds",
    "slots",
    "maintenance",
    "maintenance_notices",
    "booking_notices",
)


def query_day(day, now):
    now = now.astimezone(LOCAL)
    today = now.date()
    sunday = today + dt.timedelta(days=6 - today.weekday())
    if day is None:
        day = min(today + dt.timedelta(days=1), sunday)
    if day > sunday or dt.datetime.combine(day, dt.time(10), LOCAL) <= now:
        raise ValueError("Choose a date in this library week with a future 10:00 slot.")
    return day


def write_json(path, data):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def search_client(script, settings):
    # Both clients import the same modules as the Expo app from src/frontend.
    result = subprocess.run(
        ["node", "--experimental-transform-types", "--input-type=module", "-"],
        cwd=ROOT / "src/frontend",
        input=script.read_text(encoding="utf-8"),
        env={**os.environ, "PA5_SEARCH_INPUT": json.dumps(settings), "TZ": "Asia/Ho_Chi_Minh"},
        capture_output=True,
        encoding="utf-8",
        timeout=180,
    )
    if result.returncode:
        raise RuntimeError(
            "Search client failed. Check Node 22.20+ and the room catalogue.\n"
            + result.stderr[-700:]
        )
    return json.loads(result.stdout)


@contextmanager
def mongo(args, listener=None):
    from pymongo import MongoClient

    if args.atlas:
        from dotenv import dotenv_values

        config = dotenv_values(ROOT / "src/backend/.env", interpolate=False)
        uri = config.get("AUTH_MONGO_URI") or ""
        if config.get("AUTH_DB") != "studyspace" or not (urlsplit(uri).hostname or "").endswith(
            ".mongodb.net"
        ):
            raise RuntimeError(
                "Expected an approved Atlas connection and AUTH_DB=studyspace in src/backend/.env."
            )
        name = "studyspace"
    else:
        uri = f"mongodb://127.0.0.1:{args.mongo_port}/?directConnection=true"
        name = "studyspace_pa5_test"
    with MongoClient(
        uri,
        tz_aware=True,
        serverSelectionTimeoutMS=8000,
        connectTimeoutMS=8000,
        socketTimeoutMS=25000,
        event_listeners=[listener] if listener else [],
    ) as client:
        if not args.atlas and not client.admin.command("hello").get("setName"):
            raise RuntimeError("Local mode requires a MongoDB replica set.")
        client.admin.command("ping")
        yield client[name]


class Scope:
    """Expose only collections explicitly created during this invocation."""

    def __init__(self, raw):
        if raw.name not in ("studyspace", "studyspace_pa5_test"):
            raise RuntimeError("Unexpected database")
        self.client = raw.client
        self.prefix = "pa5_rooms_" + secrets.token_hex(10) + "_"
        self.tables = {}

    def __getitem__(self, key):
        if (
            key not in COLLECTIONS
            or key not in self.tables
            or self.tables[key].name != self.prefix + key
        ):
            raise RuntimeError("Unknown test collection")
        return self.tables[key]

    def __getattr__(self, key):
        if key not in COLLECTIONS:
            raise AttributeError(key)
        return self[key]


@contextmanager
def isolated(raw, audit_path, keys=COLLECTIONS):
    scope = Scope(raw)
    pattern = {"name": {"$regex": "^" + scope.prefix}}
    if not set(keys) <= set(COLLECTIONS) or raw.list_collection_names(filter=pattern):
        raise RuntimeError("Invalid QA namespace")
    audit = dict(prefix=scope.prefix, created=[], removed=[], cleanupVerified=False)
    try:
        for key in keys:
            name = scope.prefix + key
            scope.tables[key] = raw.create_collection(name)
            audit["created"].append(name)
            write_json(audit_path, audit)
        yield scope
    finally:
        errors = []
        for key in reversed(scope.tables):
            collection = scope[key]
            if (
                not re.fullmatch(r"pa5_rooms_[0-9a-f]{20}_" + re.escape(key), collection.name)
                or collection.name not in audit["created"]
            ):
                raise RuntimeError("Refusing cleanup outside this run")
            try:
                collection.drop()
                audit["removed"].append(collection.name)
            except Exception as error:
                errors.append(type(error).__name__)
        audit["errors"] = errors
        write_json(audit_path, audit)
        audit["remaining"] = raw.list_collection_names(filter=pattern)
        audit["cleanupVerified"] = not audit["remaining"] and not errors
        write_json(audit_path, audit)
        if not audit["cleanupVerified"]:
            raise RuntimeError(f"Incomplete QA cleanup. Check {audit_path}")


@contextmanager
def serve(application, db, port=0):
    import uvicorn
    from features.auth.api import database
    from main import app

    previous = app.dependency_overrides.copy()
    try:
        app.dependency_overrides[database] = lambda: db
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", port))
            port = sock.getsockname()[1]
            cfg = uvicorn.Config(
                application,
                host="127.0.0.1",
                port=port,
                access_log=False,
                log_level="critical",
                interface="asgi3",
            )
            server = uvicorn.Server(cfg)
            worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
            worker.start()
            try:
                deadline = time.monotonic() + 12
                while worker.is_alive() and not server.started and time.monotonic() < deadline:
                    time.sleep(0.05)
                if not server.started:
                    raise RuntimeError("QA backend did not start")
                yield f"http://127.0.0.1:{port}"
            finally:
                server.should_exit = True
                worker.join(12)
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
