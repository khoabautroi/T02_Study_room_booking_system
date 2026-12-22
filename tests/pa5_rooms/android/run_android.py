"""UC-01 and UC-02 Appium scenarios, with TC-02 and TC-05 boundary checks."""

import datetime as dt
import re
import time

from qa_runtime import write_json

from .driver import Droid
from .lab import MON, lab
from .ui_core import (
    card,
    datebutton,
    detail,
    pick,
    release_popups,
    results,
    roomlabels,
    search,
    shot,
    span,
)

DATE = "09/12/2026"
r101 = card("101", 1, 4, DATE, 10, 12)
r201 = card("201", 2, 6, DATE, 10, 12)
r202 = card("202", 2, 8, DATE, 10, 12)
short = card("201", 2, 6, DATE, 9, 11)


def check_cards(d, expected, smaller=False):
    results(d, len(expected), smaller)
    seen = roomlabels(d)
    assert seen == sorted(expected), (seen, expected)


def open_test(d):
    for _ in range(2):
        d.open()
        time.sleep(3)
        for i in range(27):
            names = [s for s, _ in d.labels()]
            if "StudySpace Skeleton" in names and ("Close" in names or "Continue" in names):
                release_popups(d)
                continue
            if (
                "StudySpace" in names
                and "Đăng nhập" in names
                and ("09/12" in names or "14/12" in str(names))
            ):
                return

            if "Something went wrong." in names:
                break
            if i > 7 and "Home" in names:
                break
            time.sleep(0.75)
    raise AssertionError("Missing StudySpace test build: " + str(names[:8]))


def exercise(d, session):
    tally = []

    def save(id, action, detail, images):
        event = {
            "id": id,
            "task": action,
            "expected_observed": detail,
            "evidence": images,
            "outcome": "Pass",
            "executed": dt.datetime.now().isoformat(timespec="seconds"),
        }
        print("PASS", id, action, flush=True)
        tally.append(event)
        write_json(d.out / "native/results.json", tally)

    def read_only(start, counts):
        assert counts == session.counts()
        events = session.trace[start:]
        assert events and all(
            e["client"] == "android" and e["method"] == "GET" and e["status"] == 200 for e in events
        ), events

    def query():
        d.press("Tìm phòng")

    session.reset("R101", "R201")
    d.set_clock(MON)
    d.adb("shell", "am", "force-stop", "host.exp.exponent")
    before = session.counts()
    idx = len(session.trace)
    open_test(d)
    time.sleep(1.2)
    release_popups(d)
    search(d)
    check_cards(d, [r101, r201])
    d.find("Đăng nhập")
    shot(d, "native/TC01-exact")
    read_only(idx, before)
    save(
        "TC-01",
        "UC-01 A",
        "Only R101 and R201, floors 1 and 2, exact interval 10-12. Still signed out, no holds or bookings.",
        ["TC01-exact"],
    )
    held = None
    for kind in ("baseline", "booking", "hold", "expired", "maintenance", "adjacent"):
        if kind == "expired":
            session.now = MON.replace(minute=5)
            d.set_clock(session.now)
            assert held is not None
            assert session.db.holds.find_one({"_id": held["_id"]}) == held
        else:
            session.options(kind)
        if kind == "hold":
            held = session.db.holds.find_one()
            assert held and session.db.holds.count_documents({}) == 1
        if kind == "maintenance":
            d.set_clock(MON)
        before = session.counts()
        idx = len(session.trace)
        query()
        for _ in range(75):
            if len(session.trace) > idx:
                break
            time.sleep(0.12)
        time.sleep(0.38)
        check_cards(d, [r202] if kind in ("booking", "hold", "maintenance") else [r201, r202])
        shot(d, "native/TC02-" + kind)
        read_only(idx, before)
    save(
        "TC-02",
        "Occupancy variants",
        "Only R202 for booking, active hold or maintenance. Both rooms at 09:05 hold expiry and with an adjacent noon booking. No shorter suggestion.",
        [
            "TC02-" + k
            for k in ("baseline", "booking", "hold", "expired", "maintenance", "adjacent")
        ],
    )
    session.short()
    before = session.counts()
    idx = len(session.trace)
    pick(d, "Bắt đầu", 9)
    query()
    check_cards(d, [short], True)
    shot(d, "native/TC03-shorter")
    d.press(short)
    assert detail(d, DATE, 9, 11)
    shot(d, "native/TC03-carried")
    d.press("Về kết quả")
    check_cards(d, [short], True)
    read_only(idx, before)
    session.short(True)
    before = session.counts()
    idx = len(session.trace)
    query()
    check_cards(d, [])
    d.find(lambda v: v.startswith("Chưa có phòng trống"))
    shot(d, "native/TC03-empty")
    read_only(idx, before)
    save(
        "TC-03",
        "UC-01 B",
        "Only R201 09-11. Same day and start in details. Blocking the first hour yields no offer.",
        ["TC03-shorter", "TC03-carried", "TC03-empty"],
    )
    session.details()
    before = session.counts()
    idx = len(session.trace)
    pick(d, "Bắt đầu", 10)
    query()
    check_cards(d, [r201])
    d.press(r201)
    assert detail(d, DATE, 10, 12)
    d.find("Còn trống")
    for x in [span(8, 9), span(14, 15), "Đã đặt", "Bảo trì"]:
        d.find(x)
    shot(d, "native/TC04-available")
    d.press("Làm mới lịch")
    time.sleep(0.42)
    assert detail(d, DATE, 10, 12)
    d.press("Về kết quả")
    check_cards(d, [r201])
    read_only(idx, before)
    save(
        "TC-04a",
        "UC-02 A",
        "R201, floor 2, 6 seats, two devices, 08-09 booking and 14-15 maintenance. Refresh remains read-only.",
        ["TC04-available"],
    )
    session.block(11, 12)
    idx = len(session.trace)
    before = session.counts()
    d.press(r201)
    assert not detail(d, DATE, 10, 12)
    d.find(lambda s: s.startswith("Bảo trì · 11:00"))
    shot(d, "native/TC04-conflict")
    d.press("Làm mới lịch")
    assert not detail(d, DATE, 10, 12)
    d.press("Về kết quả")
    check_cards(d, [card("201", 2, 6, DATE, 10, 11)], True)
    shot(d, "native/TC04-recheck")
    read_only(idx, before)
    save(
        "TC-04b",
        "UC-02 B",
        "New maintenance 11-12. Stale result reopens as unavailable. Continue disabled. Back keeps criteria and returns 10-11.",
        ["TC04-conflict", "TC04-recheck"],
    )

    session.reset("R201")
    for a, b, tag in [(7, 8, "opening"), (10, 12, "middle"), (16, 17, "closing")]:
        search(d, "09/12", a, b)
        check_cards(d, [card("201", 2, 6, DATE, a, b)])
        shot(d, "native/TC05-" + tag)
    search(d, "09/12", 10, 10)
    d.find(lambda v: v.startswith("Chọn giờ tròn"))
    shot(d, "native/TC05-zero")
    d.press("Bắt đầu 10:00")
    slots = {s for s, b in d.labels() if re.fullmatch(r"\d{2}:\d{2}", s)}
    assert not any(t in slots for t in ["06:00", "10:30", "11:30", "18:00"])
    shot(d, "native/TC05-picker")
    d.press("08:00")
    d.press(datebutton("07/12"))
    pick(d, "Kết thúc", 9)
    query()
    d.find(lambda s: "Giờ bắt đầu đã qua" in s)
    shot(d, "native/TC05-past")
    search(d, "13/12", 16, 17)
    check_cards(d, [card("201", 2, 6, "13/12/2026", 16, 17)])
    assert "14/12" not in [x[0] for x in d.labels()]
    shot(d, "native/TC05-Sunday")
    session.now = (MON + dt.timedelta(days=7)).replace(hour=6, minute=59)
    d.set_clock(session.now)
    d.adb("shell", "am", "force-stop", "host.exp.exponent")
    open_test(d)
    d.find("Hôm nay · 14/12", 20)
    search(d, "14/12", 7, 8)
    check_cards(d, [card("201", 2, 6, "14/12/2026", 7, 8)])
    shot(d, "native/TC05-next-week")
    assert session.counts() == (0, 0, 0)
    save(
        "TC-05",
        "Android search boundaries",
        "Whole hours, past slot, zero length, picker, Sunday and Monday after week rollover. Authenticated booking assertions are in http-cases.json.",
        [
            "TC05-" + k
            for k in (
                "opening",
                "middle",
                "closing",
                "zero",
                "picker",
                "past",
                "Sunday",
                "next-week",
            )
        ],
    )


def run(args):
    with Droid(args).session() as device, lab(args) as session, device.test_clock():
        try:
            exercise(device, session)
        except Exception:
            device.snap("diagnostics/controlled-error")
            raise
