# StudySpace backend

FastAPI serves health, [sign-in and permissions](../../docs/pa5/auth.md) and
[booking endpoints](features/bookings/README.md). Use a MongoDB replica set for booking transactions.

## Run locally

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python main.py
```

Verify the runtime at `http://127.0.0.1:8000/api/v1/health`.

## Structure

```text
main.py
features/
├── auth/       # includes profile
├── rooms/      # includes availability
├── bookings/   # includes cancellation and notifications
└── admin/
```

[Shared room data, availability and maintenance handoff](../../docs/pa5/rooms-integration.md)
