# StudySpace backend

FastAPI serves health, [sign-in and permissions](../../docs/pa5/auth.md) and
[booking endpoints](features/bookings/README.md). Use a MongoDB replica set for booking transactions.

## Run locally

Set `AUTH_MONGO_URI` and `AUTH_DB` in `src/backend/.env` for the shared room database.
Keep credentials in this ignored file. The local entry point loads it automatically.
Values already exported in the shell take precedence.

From `src/backend`, create the environment and install dependencies once.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Run the server in that Python environment. In a new terminal, activate it first with
`.\.venv\Scripts\Activate.ps1` if necessary.

```powershell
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
