# PA5 · Booking verification for issue #8

## Build and scope

Khoa ran the backend suite on 18 December 2026 at 22:09 ICT. The working tree was clean at `e77e1d7bbabba3d9a0498a015c674d61cdbce360`. This local candidate combines #18 (`506df4a`) and #17 (`a299487`) over main (`86dee9d`, includes #14). It also includes the booking tests and the demo account tool. It has no release tag. The team still needs to review, merge, deploy and retest the release commit.

Windows, Python 3.12.16, MongoDB 8.0.12 single-node replica set on loopback, PyMongo 4.20.3, pytest 9.2.0, coverage.py 7.18.0. FastAPI TestClient exercised API routes in process. Booking tests used a controlled clock at 09:00 ICT on 7 December and R201 on 9 December, 10:00–12:00 unless specified. Independent variants used fresh databases. Login used the real OTP verification and JWT code with captured mail. No team database writes or live email delivery were required.

## §3.2 · API and persistence checks

Case definitions follow Khoa's PA4 working copy. Confirm the final wording against the group's submitted PA4 before reporting system or acceptance results.

| Case | Passed | Observed result |
| --- | ---: | --- |
| TC-06 | 4/4 | Four distinct IDs including the creator succeeded. Three participants, a duplicate and a missing creator each returned 422 with no booking. |
| TC-07 | 4/4 | At 04:59 the hold confirmed. At 05:00 confirmation failed and B immediately acquired both hours. The wrong owner and a repeated confirmation could not consume the hold. |
| TC-08 | 13/13 | In nine races two authenticated sessions contested a two-hour interval. Every race returned one 201 and one 409. The winner confirmed exactly one booking linked to both slots. Booking, hold and maintenance conflicts in hour two left hour one free. A mismatched source rolled back confirmation. |
| TC-09 | 3/3 | Only A’s current and past reservations appeared. The roster change survived reload without changing the other records. Empty and null patches returned 422. |
| TC-10 | 2/2 | B immediately reclaimed both slots in both runs. Cancellation at 24 h produced no late notice. At 23:59:59 the admin received one matching notice. |

The 26 checks above represent five PA4 cases. Count each case once in the PA4 summary after device verification. Across the suite, 90 tests passed with no skips or failures. Nine subtests are reported separately. Ruff passed the E9, F and B rules used in PR #15.

The independent reliability run used two groups in R201 and R202, ten one-hour intervals per day for five days. A logical reservation requires one hold and one confirmation. All 100 reservations succeeded in 200 API calls. Direct reads matched the 100 confirmed bookings to 100 distinct room-hours and the expected owners. The nine concurrent trials produced zero double bookings. Repeat on the agreed test build with isolated data before claiming deployment reliability.

## §3.3 · Defects and remaining checks

No booking defect was observed in this run. One test dependency warning concerns future support for httpx in Starlette TestClient. No defect retest is claimed. Keep the device flow, real inbox delivery and the Render handoff open. Record any failure with its build, input, expected and actual result, reporter, severity, fix commit and reporter retest.

## §3.4 · Coverage

Counts below aggregate executed statements and branches across files. The threshold is 70% per core module. The scope covers the API and business logic under features, excluding tests and setup scripts. These figures include integration tests.

| Core module | Statements | Branches |
| --- | ---: | ---: |
| Auth | 161/174 (92.53%) | 35/46 (76.09%) |
| Rooms | 120/124 (96.77%) | 34/38 (89.47%) |
| Bookings | 194/198 (97.98%) | 40/42 (95.24%) |
| Overall | 475/496 (95.77%) | 109/126 (86.51%) |

![Coverage report for the local backend candidate](coverage-e77e1d7.png)

From `src/backend`, install the test requirements and use an isolated local MongoDB 8 replica set. Replace 27017 if needed. The tests skip replica-set cases without the port.

```powershell
python -m pip install -r requirements-test.txt coverage==7.18.0
$env:KHOA_LOCAL_TEST_PORT = "27017"
python -m coverage run --branch --source=features --omit="*/test_*.py,*/conftest.py,*/seed.py,*/provision.py" -m pytest -v -s -rs
python -m coverage report
python -m coverage json
python -m coverage html
```

## Staging handoff

1. Review #17 and #18 together. Confirm the exact deployed commit includes both changes. The rooms and booking dependencies should use the same database as authentication. Remove the private fixture variable from the shared service.
2. A designated operator can run `python -m tools.demo_accounts --database studyspace` from `src/backend` with the private backend environment. The local .env takes precedence. Check the displayed host and both approved university inboxes before entering ADD. Existing identities and roles are preserved. Never include the prompts, tokens or inboxes in evidence.
3. Confirm that OpenAPI lists rooms, auth, bookings and admin routes. Follow the [R201 procedure](rooms-integration.md) with a future interval this week and four distinct student IDs including the owner. Record the deployed SHA, time, device, booking ID, warning, maintenance ID, recipient and refreshed availability. Do not reuse identifiers from the local run.
4. Coordinate the four conflicts between main and updateUIdemo with Triết. Keep the shared UI in App.tsx and MyBookings.tsx, restore authenticated list, edit and cancel calls from main, and reconcile the frontend README and root .gitignore. Confirm guest access and the selected interval after sign-in.
