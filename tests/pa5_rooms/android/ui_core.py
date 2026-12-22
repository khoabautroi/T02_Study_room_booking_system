import re
import time


def hh(n):
    return f"{n:02}:00"


def span(a, b):
    return hh(a) + " – " + hh(b)


def card(number, floor, cap, day, start, end):
    return f"Phòng {number}, tầng {floor}, {day}, {span(start, end)}, {cap} chỗ, còn trống"


def roomlabels(d):
    return sorted(
        {
            n["content-desc"]
            for n in d.nodes()
            if re.match(r"Phòng .+, tầng ", n.get("content-desc", ""))
        }
    )


def datebutton(day):
    return lambda s: s == day or s == "Hôm nay · " + day


def pick(d, field, n):
    key = field + " "
    btn = d.find(lambda v: v.startswith(key) and v.endswith(":00"))
    if btn["content-desc"] == key + hh(n):
        return
    d.click(btn)
    for _ in range(12):
        chip = next(
            (
                x
                for x in d.nodes()
                if x.get("content-desc") == hh(n) and x.get("clickable") == "true"
            ),
            None,
        )
        if chip:
            break
        time.sleep(0.20)
    assert chip is not None, (field, hh(n))
    d.click(chip)
    d.find(key + hh(n))


def search(d, day="09/12", start=10, end=12):
    d.press(datebutton(day))
    pick(d, "Bắt đầu", start)
    pick(d, "Kết thúc", end)
    d.press("Tìm phòng")


def results(d, n, short=False):
    d.find(("Khung giờ ngắn hơn" if short else "Phòng phù hợp") + " · " + str(n), 19)
    time.sleep(0.24)


def shot(d, name):
    time.sleep(0.26)
    d.snap(name)
    print("Captured", name, flush=True)


def detail(d, day, start, end):
    d.find("Làm mới lịch", 18)
    d.find("Tầng 2 · 6 chỗ tham khảo")
    d.find("Phòng 201")
    d.find("Máy chiếu · Bảng trắng")
    d.find("Lịch ngày " + day)
    d.find(span(start, end))
    return d.find("Tiếp tục đặt phòng")["enabled"] == "true"


def release_popups(d):
    for _ in range(4):
        labels = [x[0] for x in d.labels()]
        if "Wait" in labels and any("isn't responding" in s for s in labels):
            d.press("Wait")
        elif "Continue" in labels and "StudySpace Skeleton" in labels:
            d.press("Continue")
        elif "Close" in labels and "StudySpace Skeleton" in labels:
            d.press("Close")
        else:
            return
        time.sleep(0.35)
