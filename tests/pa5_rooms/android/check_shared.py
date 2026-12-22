"""Optional read-only Atlas check against the shared catalogue."""

import datetime as dt
import time

import httpx
from qa_runtime import mongo, serve, write_json

from .driver import Droid
from .lab import traced_app
from .ui_core import card, detail, release_popups, results, roomlabels, search, shot


def exercise(d, base, when):
    day = when.isoformat()
    date = when.strftime("%d/%m/%Y")
    button = when.strftime("%d/%m")
    d.adb("shell", "am", "force-stop", "host.exp.exponent")
    for _ in range(2):
        d.open()
        time.sleep(5)
        for _ in range(24):
            release_popups(d)
            ss = [s for s, _ in d.labels()]
            if any(label.endswith(button) for label in ss) and "Đăng nhập" in ss:
                break
            time.sleep(0.8)
        if any(label.endswith(button) for label in ss):
            break
    d.find("Đăng nhập")
    search(d, button, 10, 12)
    raw = httpx.get(base + "/rooms", params={"day": day}, timeout=35, trust_env=False)
    raw.raise_for_status()
    data = raw.json()

    def slot(h):
        return int(dt.datetime.fromisoformat(day + f"T{h:02}:00:00+07:00").timestamp() * 1000)

    def available(row):
        return not row["room"]["locked"] and not any(
            x["start"] < slot(12)
            and x["end"] > slot(10)
            and (x["kind"] != "hold" or x["expiresAt"] > time.time() * 1000)
            for x in row["blocks"]
        )

    rows = [r["room"] for r in data if available(r)]
    expected = sorted([card(x["number"], x["floor"], x["capacity"], date, 10, 12) for x in rows])
    results(d, len(rows))
    shot(d, "shared/01-guest")
    seen = set(roomlabels(d))
    for _ in range(2):
        if len(seen) >= len(rows):
            break
        d.scroll()
        seen.update(roomlabels(d))
    assert sorted(seen) == expected, (seen, expected)
    shot(d, "shared/02-results")
    target = card("201", 2, 6, date, 10, 12)
    if target not in expected:
        raise RuntimeError("Choose a day with R201 available for 10:00–12:00.")
    for _ in range(5):
        if target in roomlabels(d):
            break
        d.scroll(down=False)
    d.press(target)
    assert detail(d, date, 10, 12)
    obj = httpx.get(base + "/rooms/R201", params={"day": day}, timeout=25, trust_env=False)
    obj.raise_for_status()
    assert obj.json() in data and obj.json()["room"]["id"] == "R201" and available(obj.json())
    d.find("Còn trống")
    shot(d, "shared/03-R201")
    d.press("Làm mới lịch")
    assert detail(d, date, 10, 12)
    d.press("Tiếp tục đặt phòng")
    d.find("Email trường")
    shot(d, "shared/04-pending-OTP")
    d.press("Hủy đăng nhập")
    assert detail(d, date, 10, 12)
    d.press("Về kết quả")
    results(d, len(rows))
    d.find("Bắt đầu 10:00")
    d.find("Kết thúc 12:00")
    shot(d, "shared/05-return")
    record = dict(
        api=base,
        at=dt.datetime.now().isoformat(),
        day=day,
        requests=[raw.status_code, obj.status_code],
        total=len(data),
        cards=expected,
        roomId="R201",
        refresh="PASS",
        cancelOTP="PASS",
        returnToResults="PASS",
        note="Read-only check of the shared Atlas catalogue through local FastAPI",
    )
    write_json(d.out / "shared/result.json", record)
    print(
        "PASS Atlas shared guest search, matched",
        len(seen),
        "cards, R201, refresh, OTP cancel/return",
        flush=True,
    )


def run(args):
    trace = []
    try:
        with (
            mongo(args) as db,
            serve(traced_app(trace, guest_only=True), db, args.api_port) as address,
            Droid(args).session() as device,
        ):
            exercise(device, address + "/api/v1", args.day)
            assert any(e["client"] == "android" for e in trace)
            assert all(e["method"] == "GET" and e["status"] == 200 for e in trace)
    finally:
        write_json(args.out / "shared/http-trace.json", trace)
