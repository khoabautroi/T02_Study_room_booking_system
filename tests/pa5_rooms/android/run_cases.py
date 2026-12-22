"""TC-01 through TC-05 using the real client and HTTP booking routes."""

import datetime as dt

from qa_runtime import LOCAL as VN
from qa_runtime import write_json

from .lab import MON, WED, lab


def exercise(session, output):
    results = []

    def save(case, scenario, seen, ok):
        row = {
            "tc": case,
            "scenario": scenario,
            "actual": seen,
            "pass": bool(ok),
            "testTime": session.now.isoformat(),
        }
        results.append(row)
        write_json(output / "http-cases.json", results)
        print(case, scenario, "PASS" if ok else "FAIL", str(seen)[:145], flush=True)

    def select(tc, name, ids, start=10, end=12, to=None):
        snap = session.counts()
        data = session.search(start, end)
        offers = data.get("offers", [])
        found = sorted(x["roomId"] for x in offers)
        short = to is not None
        ok = (
            "error" not in data
            and found == ids
            and data["shorter"] == short
            and all(
                row["day"] == WED
                and row["start"] == start
                and row["end"] == (to or end)
                and row["roomId"] == "R" + row["room"]
                and row["floor"] == int(row["room"][0])
                for row in offers
            )
            and all(item["reason"] is None for item in data.get("details", []))
        )
        save(
            tc,
            name,
            {
                "offers": offers,
                "shorter": data.get("shorter"),
                "holdBookingSlotCounts": snap,
                "noWrite": session.counts() == snap,
                "error": data.get("error"),
            },
            ok and snap == session.counts(),
        )
        return data

    session.reset("R101", "R201")
    select("TC-01", "Guest exact matches", ["R101", "R201"])
    prior = None
    index = 0
    for kind in ("baseline", "booking", "hold", "expired", "maintenance", "adjacent"):
        if kind == "expired":
            session.now += dt.timedelta(minutes=5)
            assert prior is not None
            assert session.db.holds.find_one({"_id": prior["_id"]}) == prior
        else:
            session.options(kind)
        if kind == "hold":
            prior = session.db.holds.find_one()
            assert prior and session.db.holds.count_documents({}) == 1
            index = len(session.trace)
        select(
            "TC-02",
            kind,
            ["R202"] if kind in ["booking", "hold", "maintenance"] else ["R201", "R202"],
        )
        if kind == "expired":
            events = session.trace[index:]
            assert all(e["method"] == "GET" for e in events)
            assert session.db.holds.find_one({"_id": prior["_id"]}) == prior
            results[-1]["actual"].update(sameHoldAsActiveCheck=True, onlyReadsBetweenChecks=True)
    session.short()
    select("TC-03", "shorter", ["R201"], 9, 12, 11)
    session.short(True)
    select("TC-03", "empty", [], 9, 12)
    session.details()
    data = select("TC-04", "initial search", ["R201"])
    detail = data["details"][0]
    room = detail["room"]

    def blocks(d):
        return sorted(
            (
                dt.datetime.fromtimestamp(b["start"] / 1000, VN).hour,
                dt.datetime.fromtimestamp(b["end"] / 1000, VN).hour,
                b["kind"],
            )
            for b in d["blocks"]
        )

    save(
        "TC-04",
        "room data",
        dict(room=room, blocks=blocks(detail)),
        room["capacity"] == 6
        and set(room["equipment"]) == {"Máy chiếu", "Bảng trắng"}
        and blocks(detail) == [(8, 9, "booking"), (14, 15, "maintenance")],
    )
    session.block(11, 12)
    counts = session.counts()
    changed = session.call("GET", "rooms/R201?day=" + WED, 200)
    save(
        "TC-04",
        "new maintenance",
        blocks(changed),
        blocks(changed) == [(8, 9, "booking"), (11, 12, "maintenance"), (14, 15, "maintenance")]
        and session.counts() == counts,
    )
    session.reset("R201")

    def attempt(day, start, end, valid):
        old = session.counts()
        search = session.search(start, end, day)
        if valid:
            bid = session.reserve("R201", start, end, day)
            after = session.counts()
            ok = (
                search.get("offers")
                == [dict(day=day, start=start, end=end, room="201", roomId="R201", floor=2)]
                and after[1] == old[1] + 1
            )
            info = {"confirmed": ok, "search": search.get("offers"), "records": after}
        else:
            why = session.hold("R201", start, end, day, valid=False)["detail"]
            info = {
                "serverStatus": 422,
                "detail": why if isinstance(why, str) else [item["loc"][-1] for item in why],
                "search": search.get("error"),
                "noWrite": session.counts() == old,
            }
            ok = (
                bool(search.get("error"))
                and session.counts() == old
                and (day != "2026-12-07" or "started" in why)
            )
            bid = None
        save("TC-05", f"{day} {start}-{end}", info, ok)
        return bid

    for start, end in [
        (7, 8),
        (10, 12),
        (16, 17),
        (6, 7),
        (16, 18),
        (10, 10),
        (10, 10.5),
        (10.5, 11.5),
    ]:
        session.reset("R201")
        attempt(WED, start, end, (start, end) in [(7, 8), (10, 12), (16, 17)])
    session.reset("R201")
    attempt("2026-12-07", 8, 9, False)
    sun = attempt("2026-12-13", 16, 17, True)
    attempt("2026-12-14", 7, 8, False)
    session.now = MON.replace(day=14, hour=6, minute=59)
    attempt("2026-12-14", 7, 8, True)
    mine = session.call("GET", "bookings/mine", 200, role="A")
    save(
        "TC-05",
        "Sunday still in history",
        {"historyDates": [v["day"] for v in mine["history"]]},
        sun in [v["bookingId"] for v in mine["history"]],
    )
    assert len(results) == 25 and all(r["pass"] for r in results)
    print("HTTP and actual TypeScript client checks passed:", len(results))


def run(args):
    with lab(args) as session:
        exercise(session, args.out)
