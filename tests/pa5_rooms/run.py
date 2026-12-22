"""StudySpace PA5 room checks. All servers are local; Atlas is opt-in."""

import argparse
import datetime as dt
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

from qa_runtime import LOCAL, ROOT, query_day, write_json


def port(value):
    value = int(value)
    if not 1 <= value <= 65535:
        raise argparse.ArgumentTypeError("Expected a port from 1 to 65535")
    return value


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["api", "android", "shared", "nfr01"])
    mongo = parser.add_mutually_exclusive_group()
    mongo.add_argument("--mongo-port", type=port, help="Local MongoDB replica set on 127.0.0.1")
    mongo.add_argument(
        "--atlas", action="store_true", help="Use approved Atlas settings from src/backend/.env"
    )
    parser.add_argument(
        "--day",
        type=dt.date.fromisoformat,
        help="Live 10:00–12:00 check, YYYY-MM-DD in the current week",
    )
    parser.add_argument(
        "--device", help="Serial of a dedicated Android emulator, e.g. emulator-5554"
    )
    parser.add_argument("--avd", help="Exact name of the dedicated test AVD")
    parser.add_argument("--appium-port", type=port, default=4723)
    parser.add_argument("--metro-port", type=port, default=8081)
    parser.add_argument("--api-port", type=port, default=18735)
    parser.add_argument(
        "--output-root", type=Path, default=Path(__file__).resolve().parent / "results"
    )
    args = parser.parse_args()
    if args.mode in ("android", "shared") and not (args.avd and args.device):
        parser.error("Specify both --avd and --device for the dedicated emulator.")
    if args.mode == "shared" and not args.atlas:
        parser.error("The read-only shared catalogue check requires --atlas.")
    if args.mode in ("shared", "nfr01"):
        try:
            args.day = query_day(args.day, dt.datetime.now(LOCAL))
        except ValueError as err:
            parser.error(str(err))
    elif args.day:
        parser.error("The controlled PA4 tests use a fixed week. --day is for shared or nfr01.")
    if not args.atlas and args.mongo_port is None:
        args.mongo_port = port(os.getenv("KHOA_LOCAL_TEST_PORT", "27017"))
    args.provider = "MongoDB Atlas" if args.atlas else "local MongoDB replica set"
    return args


def main():
    if not __debug__:
        raise SystemExit("Run without Python -O so scenario assertions stay enabled.")
    args = parse_args()
    now = dt.datetime.now(LOCAL)
    args.out = args.output_root.resolve() / f"{now:%Y%m%d-%H%M%S}-{args.mode}-{uuid4().hex[:8]}"
    args.out.mkdir(parents=True)
    print("Results:", args.out, flush=True)
    # Do not inherit a live email provider or database credentials in the QA backend.
    for key in list(os.environ):
        if key.startswith(("AUTH_", "BREVO_", "SMTP_", "EMAIL_", "KHOA_", "EXPO_PUBLIC_")):
            del os.environ[key]
    sys.path.insert(0, str(ROOT / "src/backend"))
    info = dict(
        mode=args.mode, provider=args.provider, started=now.isoformat(), status="INCOMPLETE"
    )
    try:

        def git(*command):
            return subprocess.check_output(
                ["git", *command], cwd=ROOT, text=True, stderr=subprocess.DEVNULL
            ).strip()

        info["head"] = git("rev-parse", "HEAD")
        info["sourceModified"] = bool(git("status", "--porcelain", "--", "src", "tests/pa5_rooms"))
    except (OSError, subprocess.CalledProcessError):
        info["head"] = None
    write_json(args.out / "run.json", info)
    try:
        if args.mode == "nfr01":
            from nfr01.nfr01 import run
        elif args.mode == "api":
            from android.run_cases import run
        elif args.mode == "android":
            from android.run_android import run
        else:
            from android.check_shared import run
        passed = run(args)
        info["status"] = "PASS" if passed is not False else "FAIL"
        if passed is False:
            raise SystemExit(1)
    except Exception as error:
        info.update(status="ERROR", error=type(error).__name__)
        # A failed connection can contain authentication details.
        if type(error).__module__.startswith(("pymongo", "dns")):
            raise SystemExit(
                f"{type(error).__name__}: check the selected MongoDB endpoint and QA permissions."
            ) from None
        raise
    finally:
        info["ended"] = dt.datetime.now(LOCAL).isoformat()
        write_json(args.out / "run.json", info)


if __name__ == "__main__":
    main()
