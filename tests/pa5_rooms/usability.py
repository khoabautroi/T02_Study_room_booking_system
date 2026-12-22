"""NFR-03. Score anonymous observations, or time one attempt per person and task."""

import argparse
import csv
import re
import sys
import time
from decimal import Decimal
from pathlib import Path

FIELDS = ("participant", "task", "seconds", "completed", "assisted")
REQUIRED = ("UC-01", "UC-03")
TASKS = {"UC-01": "Room search", "UC-03": "Booking", "UC-02": "Room details (optional)"}
SUBJECT = re.compile(r"P(?:0[1-9]|[1-9][0-9]{1,2})")
LIMIT = 180


def validate(rows):
    records = {}
    for line, row in enumerate(rows, 2):
        if set(row) != set(FIELDS) or not all(row.values()):
            raise ValueError(f"Line {line}: expected five non-empty fields.")
        person, task, seconds, completed, assisted = (row[k].strip() for k in FIELDS)
        if not SUBJECT.fullmatch(person) or task not in TASKS:
            raise ValueError(
                f"Line {line}: use P01 through P999 and UC-01, UC-03 or UC-02."
            )
        if (person, task) in records:
            raise ValueError(f"Line {line}: duplicate attempt for {person} / {task}.")
        if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", seconds) or Decimal(seconds) <= 0:
            raise ValueError(f"Line {line}: use positive seconds, e.g. 87.5.")
        if not {completed, assisted} <= {"yes", "no"}:
            raise ValueError(f"Line {line}: completed and assisted must be yes or no.")
        records[person, task] = (
            Decimal(seconds),
            completed == "yes",
            assisted == "yes",
        )
    return records


def score(rows):
    records = validate(rows)
    people = {person for person, task in records if task in REQUIRED}
    optional = [attempt for (_, task), attempt in records.items() if task == "UC-02"]
    note = ""
    if optional:
        count = sum(
            done and not helped and sec <= LIMIT for sec, done, helped in optional
        )
        note = f"\nUC-02 (optional) {count}/{len(optional)} within 180 s without assistance, excluded from NFR-03."
    if not people:
        return "NFR-03 NOT RUN — no observations for room search or booking." + note
    lines = []
    verdicts = []
    for task in REQUIRED:
        attempts = [records[p, task] for p in people if (p, task) in records]
        passed = sum(
            done and not help_used and sec <= LIMIT for sec, done, help_used in attempts
        )
        total = len(attempts)
        missing = sorted(people - {p for p, t in records if t == task})
        if missing:
            verdicts.append("INCOMPLETE")
            lines.append(
                f"{task} INCOMPLETE — {total}/{len(people)} observed. Missing {', '.join(missing)}."
            )
            continue
        result = "PASS" if passed * 10 >= total * 9 else "FAIL"
        verdicts.append(result)
        times = [sec for sec, _, _ in attempts]
        lines.append(
            f"{task} {passed}/{total} ({100 * passed / total:.1f}%) — {result}. "
            f"{TASKS[task]} took {min(times)}–{max(times)} s across recorded attempts."
        )
    if "INCOMPLETE" in verdicts:
        overall = "INCOMPLETE"
    else:
        overall = "PASS" if all(v == "PASS" for v in verdicts) else "FAIL"
    return (
        "\n".join(
            [
                f"NFR-03 {overall} — Usability",
                f"Participants with at least one required observation: {len(people)}.",
                "Each task requires at least 90% unassisted completion within 180 seconds.",
                "Booking starts on the available room details screen after sign-in and ends at the correct booking receipt.",
                *lines,
            ]
        )
        + note
    )


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle, strict=True)
        if reader.fieldnames != list(FIELDS):
            raise ValueError("Expected header: " + ",".join(FIELDS))
        return list(reader)


def answer(prompt):
    while True:
        value = input(prompt + " [y/n] ").strip().lower()
        if value in ("y", "n"):
            return "yes" if value == "y" else "no"


def append_once(path, row):
    # Recheck before appending. Never edit an earlier observation.
    validate([*read_csv(path), row])
    with path.open("ab+") as handle:
        handle.seek(-1, 2)
        separator = b"" if handle.read(1) in (b"\r", b"\n") else b"\n"
        handle.write(
            separator + (",".join(row[k] for k in FIELDS) + "\n").encode("ascii")
        )


def observe(path):
    print(
        "Người quan sát bấm giờ và trả lời trên máy tính. Sinh viên chỉ dùng ứng dụng.\nKhông nhập tên, MSSV, email hay OTP vào công cụ ghi nhận."
    )
    while True:
        records = validate(read_csv(path))
        person = (
            input("\nMã người thử (P01, P02... hoặc Enter để kết thúc): ")
            .strip()
            .upper()
        )
        if not person:
            break
        if not SUBJECT.fullmatch(person):
            print("Dùng mã P01 đến P999.")
            continue
        task = (
            "UC-0"
            + input("1 = Tìm phòng | 3 = Đặt phòng | 2 = Chi tiết (tùy chọn): ").strip()
        )
        if task not in TASKS or (person, task) in records:
            print("Mã tác vụ không hợp lệ hoặc lượt này đã được ghi.")
            continue
        print(
            {
                "UC-01": "Bắt đầu ở trang tìm kiếm. Dừng khi nêu đúng phòng, tầng, ngày và giờ.",
                "UC-03": "Đã đăng nhập, ở chi tiết phòng trống, chưa giữ chỗ. Dừng khi có biên nhận đúng nhóm và lịch.",
                "UC-02": "Quan sát thêm về chi tiết. Tác vụ này không tính vào NFR-03.",
            }[task]
        )
        if input("Đọc đề xong, nhấn Enter để BẮT ĐẦU (gõ x để quay lại). ").strip():
            continue
        start = time.monotonic_ns()
        input("Đang đo. Nhấn Enter khi hoàn thành hoặc dừng thử. ")
        elapsed = time.monotonic_ns() - start
        # Round up to the next millisecond so a late attempt never rounds down to 180 s.
        ms = (elapsed + 999_999) // 1_000_000
        seconds = f"{ms // 1000}.{ms % 1000:03d}"
        print(f"{person} | {task} | {seconds} s")
        done = answer("Hoàn thành đúng yêu cầu?")
        helped = answer("Có nhận trợ giúp trong khi đo?")
        print(
            f"completed={done}, assisted={helped}. Ghi cả lượt thất bại, quá giờ hoặc có trợ giúp."
        )
        while answer("Xác nhận hai câu trả lời?") == "no":
            done = answer("Hoàn thành đúng yêu cầu?")
            helped = answer("Có nhận trợ giúp trong khi đo?")
            print(f"completed={done}, assisted={helped}")
        append_once(path, dict(zip(FIELDS, (person, task, seconds, done, helped))))
        print("Đã lưu vào", path)
        print(score(read_csv(path)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument(
        "--record",
        action="store_true",
        help="Time and append observations interactively.",
    )
    parser.add_argument(
        "--report",
        action="store_true",
        help="Export the English summary next to the CSV.",
    )
    args = parser.parse_args()
    path = args.csv_file
    try:
        if args.record and not path.exists():
            with path.open("x", encoding="utf-8", newline="") as handle:
                csv.writer(handle).writerow(FIELDS)
        summary = score(read_csv(path))
        if args.record:
            print(summary)
            observe(path)
            summary = score(read_csv(path))
        print(summary)
        if args.report:
            target = path.with_name(path.name + ".PA5.txt")
            heading = (
                "StudySpace | PA5 section 3.1 | Generated from " + path.name + "\n"
            )
            if target.exists() and not target.read_text(encoding="utf-8").startswith(
                heading
            ):
                raise ValueError(f"Refusing to replace an unrelated file: {target}")
            target.write_text(heading + summary + "\n", encoding="utf-8")
            print("PA5:", target)
    except (ValueError, OSError, csv.Error) as exc:
        parser.error(str(exc))
    except (KeyboardInterrupt, EOFError):
        print(
            "\nStopped. Saved rows are retained. Rerun --report to update the summary.",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
