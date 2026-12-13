# Gia Huy — PA5, 11–12 December

## 11 December — expected behaviours (not execution results)
Reference: Khoa's `pa5/khoa-health-r201`, `docs/pa5/vi-du-dat-phong.md`; issues #8, #10, #11.

Use local time UTC+7. Booking window: R201, 12 Dec 2026, [10:00,12:00). The two runs start from independent empty fixtures.

- Run 1: A confirms at 09:03 on 11 Dec. An overlapping maintenance request must warn the administrator before making changes. Dismissal preserves the booking. Confirmation cancels the affected booking, saves the block, and triggers FR-21 notification. After 09:05 the booking remains busy unless cancelled.
- Run 2: the hold expires at 09:05; R201 becomes available. The administrator can save the maintenance block without an existing booking conflict. Search must then exclude R201 for the overlapping interval. Adjacent non-overlapping slots remain available if no other conflict exists.
- Reference: PA2 FR-20/21 and BR-09/12; PA3 §6.2.6; PA4 TC-12/13.

## 12 December — room CRUD and availability

This patch uses the actual files on Khoa's branch as its base. It preserves his health route and app check. The catalogue is an in-memory development fixture (R201), not the final MongoDB Atlas repository. Admin authorization and real occupancy integration are scheduled for later days (#11). The fixture routes are OFF by default. Do not enable them on a public deployment or connect them to real data. The occupied-room guard is unit-tested with injected fixture occupancy only. Room edits persist within the current server process, not across restarts.

### Apply on a clean branch (PowerShell, repository root)

```powershell
git status
git fetch origin
git switch -c pa5/giahuy-room-catalogue origin/pa5/khoa-health-r201
git apply --check "C:\path\to\gia-huy-pa5.patch"
git apply "C:\path\to\gia-huy-pa5.patch"
git status
```

If the branch already exists, inspect its changes before applying. If `--check` fails because teammates changed the files, do not overwrite them; reconcile with the team. This patch includes docs and monitoring script. Do not commit virtual environments, secrets, node_modules or test logs containing private data.

### Local backend

```powershell
cd src/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install pytest httpx
.\.venv\Scripts\python.exe -m pytest -q features/admin/test_room_catalogue.py
$env:STUDYSPACE_ADMIN_FIXTURE="1"
.\.venv\Scripts\python.exe main.py
```

Use `http://127.0.0.1:8000/docs` to test room creation, edits, duplicates, deletion and status changes. Use only a trusted local development network. To test the mobile screen in another terminal at the repository root:

```powershell
cd src/frontend
npm ci
$env:EXPO_PUBLIC_ADMIN_FIXTURE="1"
npx expo start
```

Press `a` with an Android emulator running. On a real phone, follow Khoa's README and configure `EXPO_PUBLIC_API_URL` for your computer's LAN IPv4 address. On the health screen, open Room management (fixture). Add R209 (floor 2, capacity 6, Whiteboard), edit to capacity 8 and add Projector; check duplicate rejection, toggle Locked/Active and delete with confirmation. The Expo screen has not been executed on a device by the assistant; record your actual observations. The local API tests do not constitute formal TC-11 execution.

### Deploy health endpoint (Render, as specified by PA3)

Commit only the changes after review, then push your own branch to the team repository (or fork if necessary) and coordinate deployment with Khoa. Create/select a Python web service in the team's Render account. Link the correct repository/branch; root directory `src/backend`; build command `pip install -r requirements.txt`; start command `uvicorn main:app --host 0.0.0.0 --port $PORT`; health check path `/api/v1/health`. Keep `STUDYSPACE_ADMIN_FIXTURE` unset or 0. Use an approved always-on hosting option if available; free service sleeping/cold starts can affect measurement. Do not upgrade/pay without team approval. If no persistent hosting is available, disclose the deviation instead of inventing uptime. Confirm the deployed URL returns HTTP 200 and `{"status":"ok"}`. Record deployed commit and URL.

### Start actual 168-hour monitoring immediately after deployment

On an independently running machine (not a sleeping laptop), from the repository root:

```powershell
python scripts/health_monitor.py --url "https://YOUR-SERVICE.onrender.com/api/v1/health" --log evidence/health-live.csv --interval 300
```

The script makes a real check every 5 minutes and appends UTC timestamp, HTTP status, latency and result to CSV. Keep it running; do not change URL or cadence in a single log. Alternatively use an independent uptime service configured for equivalent checks and export actual results. A machine that sleeps or a stopped monitor leaves gaps; do not mark missing intervals as UP. The script's result is sampled HTTP availability, not proof of database/booking readiness. Its summary does not exclude planned maintenance automatically; document approved maintenance windows separately and preserve the raw log. Do not backdate monitoring or manufacture rows. A full 168-hour window must actually elapse before claiming the NFR-06 result.

```powershell
python scripts/health_monitor.py --log evidence/health-live.csv --interval 300 --summary
```

Report elapsed hours, number of UP/DOWN checks, missing samples and sampled availability. The summary only sets target_met when the observation spans at least 168 hours, cadence is regular and UP/total is ≥99% (without planned exclusions). If the deadline arrives earlier, report measured duration and incomplete NFR-06 evidence, as #11 permits.

### Review Khoa's PR if you volunteer as the device tester

Start from his original health screen, verify connected, stop FastAPI and tap retry, restart FastAPI and tap retry. Report actual device and the three observed statuses to the PR; do not report success unless you ran it.
