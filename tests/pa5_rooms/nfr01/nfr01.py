"""Exercise RoomService.search with 50 synchronized users on the loopback API."""

import csv
import datetime as dt
import math
import sys
import threading
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

import fastapi
import pymongo
import uvicorn
from pymongo import monitoring
from qa_runtime import LOCAL, isolated, mongo, search_client, serve, write_json


def now():
    return dt.datetime.now(LOCAL)


def percentile(times, q):
    return times[math.ceil(len(times) * q) - 1]


def stats(rows):
    times = sorted(x["ms"] for x in rows)
    errors = sum(not r["valid"] for r in rows)
    return dict(
        count=len(rows),
        valid=len(rows) - errors,
        errors=errors,
        http200=sum(r["http"] == 200 for r in rows),
        over2s=sum(r["ms"] > 2000 for r in rows),
        p50_ms=round(percentile(times, 0.50), 2),
        p95_ms=round(percentile(times, 0.95), 2),
        p99_ms=round(percentile(times, 0.99), 2),
        max_ms=round(percentile(times, 1), 2),
        passNFR=errors == 0 and percentile(times, 0.95) <= 2000,
    )


class Ops(monitoring.CommandListener):
    def __init__(self):
        self.counts = Counter()
        self.fails = Counter()
        self.lock = threading.Lock()

    def started(self, e):
        pass

    def succeeded(self, e):
        with self.lock:
            self.counts[e.command_name] += 1

    def failed(self, e):
        with self.lock:
            self.fails[e.command_name] += 1


@contextmanager
def catalogue(args, db, which):
    """Read the existing Atlas catalogue for full matches, seed other profiles in a fresh scope."""
    from features.rooms.provision import CATALOGUE

    if which == "exact" and args.atlas:
        yield db
        return
    with isolated(db, args.out / f"{which}-cleanup.json", ("rooms", "slots")) as dataset:
        dataset.rooms.create_index([("floor", 1), ("number", 1)], unique=True)
        dataset.slots.create_index([("_id.room", 1), ("_id.hour", 1)], unique=True)
        dataset.rooms.insert_many(
            [
                dict(
                    _id="R" + num,
                    number=num,
                    floor=floor,
                    capacity=cap,
                    equipment=items,
                    locked=num == "203",
                )
                for num, floor, cap, items in CATALOGUE
            ]
        )
        if which == "shorter":
            dataset.slots.insert_many(
                [
                    dict(
                        _id={
                            "room": "R" + num,
                            "hour": dt.datetime.combine(
                                args.day, dt.time(11 if num == "201" else 10), LOCAL
                            ),
                        },
                        kind="maintenance",
                    )
                    for num, *_ in CATALOGUE
                    if num != "203"
                ]
            )
        yield dataset


class CounterApp:
    def __init__(self, path, query):
        self.active = self.peak = self.total = 0
        self.statuses = Counter()
        self.path = path
        self.query = query

    async def __call__(self, scope, receive, send):
        from main import app

        if scope["type"] != "http":
            return await app(scope, receive, send)
        if (
            scope["path"] != self.path
            or scope["query_string"] != self.query
            or scope["method"] != "GET"
        ):
            await send({"type": "http.response.start", "status": 403, "headers": []})
            await send({"type": "http.response.body", "body": b""})
            return
        self.total += 1
        self.active += 1
        self.peak = max(self.active, self.peak)

        async def emit(event):
            if event["type"] == "http.response.start":
                self.statuses[event["status"]] += 1
            await send(event)

        try:
            await app(scope, receive, emit)
        finally:
            self.active -= 1


def profile(which, args):
    day = args.day
    ops = Ops()
    print("START", which, now().isoformat(timespec="seconds"), flush=True)
    with mongo(args, ops) as db, catalogue(args, db, which) as view:
        expected = ["R101", "R102", "R104", "R201", "R202"] if which == "exact" else ["R201"]
        ids = sorted(x["_id"] for x in view.rooms.find({}, {"_id": 1}))
        if len(ids) != 6 or not set(expected) <= set(ids):
            raise RuntimeError("Use the six PA5 rooms and a date with the expected availability.")
        monitor = CounterApp("/api/v1/rooms", f"day={day}".encode("ascii"))
        with serve(monitor, view) as origin:
            before = ops.counts.copy()
            settings = dict(origin=origin, scenario=which, day=day.isoformat(), expected=expected)
            data = search_client(Path(__file__).with_name("search.mjs"), settings)
            reqOps = dict(ops.counts - before)
            write_json(args.out / f"{which}-raw.json", data)
        rows = data["rows"]
        assert len(rows) == 250 and len(data["warmups"]) == 10 and data["peaks"] == [50] * 5
        assert all(len({v["user"] for v in rows if v["round"] == i}) == 50 for i in range(1, 6))
        assert not set(reqOps).intersection(
            {"insert", "update", "delete", "drop", "create", "createIndexes", "findAndModify"}
        )
        summary = dict(
            scenario=which,
            day=day.isoformat(),
            roomCount=len(ids),
            expected=expected,
            expectedInterval="10:00-12:00" if which == "exact" else "10:00-11:00",
            start=data["startTime"],
            end=data["endTime"],
            node=data["node"],
            clientPeaks=data["peaks"],
            peakServer=monitor.peak,
            observedRequests=monitor.total,
            observedHTTP=dict(monitor.statuses),
            commandsWithWarmups=reqOps,
            failedCommands=dict(ops.fails),
            overall=stats(rows),
            byRound=[stats([v for v in rows if v["round"] == i]) for i in range(1, 6)],
        )
        summary["httpVerified"] = monitor.total == 260 and monitor.statuses[200] == 260
        write_json(args.out / f"{which}-summary.json", summary)
        print(
            "RESULT",
            which,
            summary["overall"],
            "HTTP peak",
            monitor.peak,
            "MongoDB reads",
            reqOps.get("find"),
            flush=True,
        )
        return summary, rows


def run(args):
    samples = []
    summary = dict(
        runLocal=now().isoformat(),
        application="StudySpace",
        requirement="NFR-01",
        thresholdMs=2000,
        users=50,
        provider=args.provider,
        method="P95 nearest rank for each workload. Five rounds of 50 users, excluding 10 warm-ups per workload.",
        scope="RoomService.search through FastAPI and MongoDB including response validation and offer selection. Excludes Android rendering and the device-to-API network.",
        route="GET /api/v1/rooms?day=" + args.day.isoformat(),
        tools=dict(
            python=sys.version.split()[0],
            pymongo=pymongo.version,
            uvicorn=uvicorn.__version__,
            fastapi=fastapi.__version__,
        ),
    )
    for which in ("exact", "shorter"):
        item, rows = profile(which, args)
        summary[which] = item
        samples.extend([{"scenario": which, **v} for v in rows])
    summary["passNFR"] = all(
        summary[k]["overall"]["passNFR"] and summary[k]["httpVerified"]
        for k in ("exact", "shorter")
    )
    with (args.out / "samples.csv").open("w", newline="", encoding="utf8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(samples[0]))
        writer.writeheader()
        writer.writerows(samples)
    write_json(args.out / "summary.json", summary)
    print("NFR-01", "PASS" if summary["passNFR"] else "FAIL", flush=True)
    return summary["passNFR"]
