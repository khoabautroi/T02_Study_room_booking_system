"""Regression checks for the PA5 tooling. No server, emulator or credentials required."""

import datetime as dt
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import mongomock
from nfr01.nfr01 import stats
from qa_runtime import LOCAL, Scope, isolated, query_day


class PerformanceTests(unittest.TestCase):
    @staticmethod
    def samples():
        return [dict(ms=2000, http=200, valid=True) for _ in range(19)] + [
            dict(ms=3000, http=200, valid=True)
        ]

    def test_nearest_rank_at_limit(self):
        summary = stats(self.samples()[::-1])
        self.assertEqual(summary["p95_ms"], 2000)
        self.assertEqual(summary["over2s"], 1)
        self.assertTrue(summary["passNFR"])

    def test_no_rounding_before_threshold(self):
        rows = self.samples()
        rows[0]["ms"] = 2000.001
        self.assertFalse(stats(rows)["passNFR"])

    def test_invalid_response_even_if_http_ok(self):
        rows = self.samples()
        rows[0]["valid"] = False
        self.assertFalse(stats(rows)["passNFR"])


class CalendarTests(unittest.TestCase):
    sunday = dt.datetime(2026, 12, 13, 9, 59, tzinfo=LOCAL)

    def test_sunday_morning(self):
        self.assertEqual(query_day(None, self.sunday), self.sunday.date())

    def test_no_future_slot_after_sunday_start(self):
        with self.assertRaises(ValueError):
            query_day(None, self.sunday.replace(hour=10, minute=0))

    def test_next_week_rejected(self):
        with self.assertRaises(ValueError):
            query_day(self.sunday.date() + dt.timedelta(days=1), self.sunday)


class IsolationTests(unittest.TestCase):
    def test_no_shared_data_touched_on_test_failure(self):
        db = mongomock.MongoClient().studyspace
        db.rooms.insert_one({"_id": "untouched"})
        # mongomock retains dropped collection names only in its filtered view.
        # Apply the same prefix check to the unfiltered list of live collections.
        list_live = db.list_collection_names

        def matching_names(*, filter=None):
            if filter is None:
                return list_live()
            return [name for name in list_live() if re.match(filter["name"]["$regex"], name)]

        with (
            patch.object(db, "list_collection_names", matching_names),
            tempfile.TemporaryDirectory() as folder,
        ):
            audit = Path(folder) / "cleanup.json"
            with self.assertRaisesRegex(ValueError, "scenario error"):
                with isolated(db, audit, ("rooms", "holds")) as scope:
                    scope.rooms.insert_one({"_id": "test"})
                    with self.assertRaises(RuntimeError):
                        scope["slots"]
                    raise ValueError("scenario error")
            info = json.loads(audit.read_text(encoding="utf-8"))
            self.assertTrue(info["cleanupVerified"])
            self.assertEqual(len(info["created"]), 2)
            self.assertCountEqual(info["created"], info["removed"])
        self.assertEqual(db.list_collection_names(), ["rooms"])
        self.assertEqual(list(db.rooms.find()), [{"_id": "untouched"}])

    def test_reject_unexpected_database(self):
        with self.assertRaises(RuntimeError):
            Scope(mongomock.MongoClient().other)


if __name__ == "__main__":
    unittest.main()
