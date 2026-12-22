"""Regression tests use only in-memory records or a temporary directory."""

import io
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import usability as u


def row(person="P01", task="UC-01", seconds="180", done="yes", helped="no"):
    return dict(zip(u.FIELDS, (person, task, seconds, done, helped)))


class UsabilityTests(unittest.TestCase):
    def test_empty_is_not_run(self):
        self.assertIn("NOT RUN", u.score([]))
        self.assertIn("NOT RUN", u.score([row(task="UC-02")]))

    def test_search_and_details_are_not_booking(self):
        result = u.score([row(), row(task="UC-02")])
        self.assertIn("NFR-03 INCOMPLETE", result)
        self.assertIn("UC-03 INCOMPLETE", result)

    def test_only_search_and_booking_required(self):
        result = u.score([row(), row(task="UC-03"), row(task="UC-02", done="no")])
        self.assertIn("NFR-03 PASS", result)
        self.assertIn("UC-02 (optional) 0/1", result)

    def test_same_people_required(self):
        result = u.score([row(), row("P02", "UC-03")])
        self.assertIn("NFR-03 INCOMPLETE", result)
        self.assertIn("Missing P01", result)
        self.assertIn("Missing P02", result)

    def test_boundary_and_unsuccessful_attempts(self):
        for booking in (
            row(task="UC-03", seconds="180.001"),
            row(task="UC-03", done="no"),
            row(task="UC-03", helped="yes"),
        ):
            with self.subTest(booking=booking):
                report = u.score([row(), booking])
                self.assertIn("NFR-03 FAIL", report)
                self.assertIn("UC-01 1/1 (100.0%)", report)
                self.assertIn("UC-03 0/1", report)

    def test_no_pooling(self):
        rows = [row(f"P{i:02d}", task) for task in u.REQUIRED for i in range(1, 11)]
        rows[-1]["assisted"] = "yes"
        self.assertIn("NFR-03 PASS", u.score(rows))
        self.assertIn("UC-03 9/10 (90.0%)", u.score(rows))
        rows[-2]["completed"] = "no"
        self.assertIn("UC-03 8/10 (80.0%)", u.score(rows))
        self.assertIn(
            "NFR-03 FAIL", u.score(rows)
        )  # 18/20 pooled would incorrectly pass

    def test_invalid_input(self):
        for rows in (
            [row(), row()],
            [row("Student")],
            [row(task="UC-04")],
            [row(seconds="NaN")],
            [row(seconds="0")],
            [row(seconds="-1")],
            [row(helped="")],
            [row(done="maybe")],
            [row(seconds="inf")],
        ):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                u.score(rows)

    def test_cli_observer_creates_csv_and_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            csv_file = Path(tmp) / "session.csv"
            answers = [
                "P01",
                "1",
                "",
                "",
                "y",
                "n",
                "y",
                "P01",
                "3",
                "",
                "",
                "y",
                "y",
                "n",
                "y",
                "n",
                "y",
                "",
            ]
            with (
                patch(
                    "sys.argv", ["usability.py", str(csv_file), "--record", "--report"]
                ),
                patch("builtins.input", side_effect=answers),
                patch(
                    "time.monotonic_ns",
                    side_effect=[0, 180_000_000_000, 0, 180_000_000_001],
                ),
                redirect_stdout(io.StringIO()),
            ):
                self.assertEqual(u.main(), 0)
            self.assertEqual(
                u.read_csv(csv_file),
                [row(seconds="180.000"), row(task="UC-03", seconds="180.001")],
            )
            report = Path(str(csv_file) + ".PA5.txt").read_text(encoding="utf-8")
            self.assertIn("NFR-03 FAIL", report)
            self.assertIn("UC-01 1/1", report)
            self.assertIn("UC-03 0/1", report)

    def test_append_preserves_bom_and_rejects_duplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            csv_file = Path(tmp) / "session.csv"
            csv_file.write_text(",".join(u.FIELDS), encoding="utf-8-sig")
            u.append_once(csv_file, row())
            prior = csv_file.read_bytes()
            with self.assertRaises(ValueError):
                u.append_once(csv_file, row())
            self.assertEqual(prior, csv_file.read_bytes())
            self.assertEqual(u.read_csv(csv_file), [row()])

    def test_wrong_header_and_unrelated_report_protected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "session.csv"
            path.write_text("task,person\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                u.read_csv(path)
            path.write_text(",".join(u.FIELDS), encoding="utf-8")
            report = Path(str(path) + ".PA5.txt")
            report.write_text("personal notes", encoding="utf-8")
            with (
                patch("sys.argv", ["usability.py", str(path), "--report"]),
                self.assertRaises(SystemExit),
                redirect_stdout(io.StringIO()),
                redirect_stderr(io.StringIO()),
            ):
                u.main()
            self.assertEqual(report.read_text(encoding="utf-8"), "personal notes")


if __name__ == "__main__":
    unittest.main()
