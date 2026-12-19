"""StudySpace T02: check one developer's Atlas login without changing data.

From src/backend with your personal .env (or one *_dev.env file):
    python -m pip install pymongo python-dotenv
    python check_atlas.py
Or point to a private file outside the repository:
    python check_atlas.py /path/to/your_dev.env

Only share the PASS line. Keep the connection string and .env private.
"""

import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

try:
    from dotenv import dotenv_values
    from pymongo import MongoClient
    from pymongo.errors import ConfigurationError, OperationFailure, PyMongoError
except ImportError:
    sys.exit("SETUP: python -m pip install pymongo python-dotenv")


HOST = re.compile(r"studyspacecluster\.[a-z0-9-]+\.mongodb\.net")
DEV_USER = re.compile(r"[a-zA-Z0-9_-]+_dev")
ROOMS = {"R101", "R102", "R104", "R201", "R202", "R203"}


def choose_file():
    if len(sys.argv) > 2:
        sys.exit("FILE: python check_atlas.py <filename.env>")
    if len(sys.argv) == 2:
        path = Path(sys.argv[1])
        if path.name != ".env" and not path.match("*_dev.env"):
            sys.exit("FILE: use .env or your own *_dev.env file.")
        return path
    paths = [Path(".env"), *Path.cwd().glob("*_dev.env")]
    files = [p for p in paths if p.is_file()]
    if len(files) != 1:
        sys.exit("FILE: specify one file, e.g. python check_atlas.py .env")
    return files[0]


def check():
    path = choose_file()
    if not path.is_file():
        sys.exit("FILE: missing file. Check folder and hidden .txt extension.")
    config = dotenv_values(path, encoding="utf-8-sig", interpolate=False)
    uri = config.get("AUTH_MONGO_URI") or ""
    parsed = urlsplit(uri)
    user = parsed.username
    if config.get("AUTH_DB") != "studyspace":
        sys.exit("CONFIG: expected AUTH_DB=studyspace.")
    if (
        parsed.scheme != "mongodb+srv"
        or not HOST.fullmatch(parsed.hostname or "")
        or not DEV_USER.fullmatch(user or "")
        or not parsed.password
        or "<" in uri
        or (path.name != ".env" and path.stem != user)
    ):
        sys.exit("CONFIG: check your personal StudySpace URI and filename.")
    print("Account:", user, "| Database: studyspace")
    if config.get("KHOA_BOOKING_MONGO_URI"):
        print("NOTE: private booking URI present. This check uses AUTH_MONGO_URI only.")
    with MongoClient(
        uri,
        serverSelectionTimeoutMS=12000,
        connectTimeoutMS=8000,
        socketTimeoutMS=10000,
    ) as client:
        client.admin.command("ping")
        print("PING OK")
        rows = client.studyspace.rooms.find({"_id": {"$in": sorted(ROOMS)}}, {"_id": 1})
        found = {r["_id"] for r in rows}
        if found != ROOMS:
            sys.exit(
                "READ OK | Missing demo rooms: " + ", ".join(sorted(ROOMS - found))
            )
        print("PASS |", user, "| studyspace | 6/6 rooms |", " ".join(sorted(found)))


if __name__ == "__main__":
    try:
        check()
    except OperationFailure as exc:
        if exc.code == 13:
            sys.exit("PERMISSION: check read access to studyspace.rooms.")
        sys.exit(f"ATLAS ERROR {exc.code}: check your database user and password.")
    except ConfigurationError:
        sys.exit("CONFIG/DNS: check URI, DNS and driver dependencies.")
    except (OSError, ValueError):
        sys.exit("FILE/CONFIG: check .env file, encoding and connection settings.")
    except PyMongoError:
        sys.exit("NETWORK: check current public IP, Atlas IP Access List, VPN and DNS.")
    except Exception:  # noqa: BLE001 - avoid exposing credentials in driver tracebacks
        sys.exit(
            "CHECK FAILED: review the configuration locally. Do not share secrets."
        )
